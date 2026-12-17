"""Rule-based email classifier and company matcher. Pure functions, so every rule is unit-testable."""

import re
from dataclasses import dataclass
from email.utils import parseaddr

from rapidfuzz import fuzz

from .models import EmailType, Status

T = EmailType

# Applicant tracking systems send on behalf of companies; their domain says nothing about the company.
ATS_DOMAINS = (
    "myworkday.com",
    "workday.com",
    "greenhouse.io",
    "greenhouse-mail.io",
    "lever.co",
    "smartrecruiters.com",
    "icims.com",
    "ashbyhq.com",
    "jobvite.com",
    "taleo.net",
    "successfactors.com",
    "bamboohr.com",
    "workablemail.com",
    "workable.com",
    "recruitee.com",
    "hackerrank.com",
    "codesignal.com",
    "codility.com",
    "linkedin.com",
    "indeed.com",
)
WEBMAIL_DOMAINS = ("gmail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com")

# (phrases, weight). Weight breaks ties toward the more consequential type: a rejection usually also
# says "thank you for applying", so rejection outweighs confirmation.
RULES: dict[EmailType, tuple[tuple[str, ...], float]] = {
    T.offer: (
        (
            "pleased to offer",
            "offer of employment",
            "extend an offer",
            "extend you an offer",
            "offer letter",
            "excited to offer",
            "happy to offer",
            "job offer",
        ),
        3.0,
    ),
    T.rejection: (
        (
            "unfortunately",
            "not to move forward",
            "not be moving forward",
            "not moving forward",
            "other candidates",
            "will not be proceeding",
            "won't be proceeding",
            "position has been filled",
            "regret to inform",
            "not been selected",
            "not selected",
            "decided to pursue",
            "no longer under consideration",
        ),
        2.5,
    ),
    T.assessment: (
        (
            "online assessment",
            "coding challenge",
            "assessment",
            "hackerrank",
            "codesignal",
            "codility",
            "take-home",
            "technical challenge",
            "complete the test",
        ),
        1.5,
    ),
    T.interview: (
        (
            "interview",
            "schedule a call",
            "phone screen",
            "your availability",
            "speak with you",
            "meet with the team",
            "chat with you",
            "book a time",
        ),
        1.5,
    ),
    T.confirmation: (
        (
            "thank you for applying",
            "thanks for applying",
            "application received",
            "received your application",
            "application has been received",
            "we have received",
            "thank you for your interest",
            "application submitted",
            "successfully submitted",
            "thanks for your application",
            "thank you for your application",
        ),
        1.0,
    ),
}

TYPE_TO_STATUS: dict[EmailType, Status] = {
    T.confirmation: Status.applied,
    T.assessment: Status.assessment,
    T.interview: Status.interview,
    T.rejection: Status.rejected,
    T.offer: Status.offer,
}

GENERIC_NAME_WORDS = {
    "recruiting",
    "recruitment",
    "recruiter",
    "careers",
    "career",
    "talent",
    "acquisition",
    "team",
    "hiring",
    "jobs",
    "job",
    "hr",
    "people",
    "no",
    "reply",
    "noreply",
    "donotreply",
    "do",
    "not",
    "notifications",
    "notification",
    "via",
    "the",
    "university",
    "campus",
    "workday",
    "greenhouse",
    "lever",
    "icims",
    "smartrecruiters",
    "ashby",
    "talentacquisition",
    "apply",
    "applications",
    "hackerrank",
    "codesignal",
    "codility",
    "linkedin",
    "indeed",
}
COMPANY_SUFFIXES = re.compile(r"\b(inc|ltd|llc|corp|corporation|co|company|limited|plc|group)\b\.?")


@dataclass(frozen=True)
class Classification:
    type: EmailType
    score: float


@dataclass(frozen=True)
class Extracted:
    company: str | None
    company_score: float
    role: str | None


def _norm(text: str) -> str:
    text = COMPANY_SUFFIXES.sub(" ", text.lower())
    return " ".join(re.sub(r"[^a-z0-9&]+", " ", text).split())


def _split_sender(sender: str) -> tuple[str, str, str]:
    """'Stripe Recruiting <no-reply@greenhouse.io>' -> ('Stripe Recruiting', 'no-reply', 'greenhouse.io')."""
    name, addr = parseaddr(sender)
    local, _, domain = addr.lower().partition("@")
    return name, local, domain


def _is_ats(domain: str) -> bool:
    return any(domain == d or domain.endswith("." + d) for d in ATS_DOMAINS)


def _domain_root(domain: str) -> str:
    """careers.rbc.com -> rbc; shopify.co.uk -> shopify. Empty for ATS and webmail domains."""
    if not domain or _is_ats(domain) or domain in WEBMAIL_DOMAINS:
        return ""
    labels = domain.split(".")
    if len(labels) >= 3 and len(labels[-2]) <= 3:  # co.uk, com.au
        return labels[-3]
    return labels[-2] if len(labels) >= 2 else labels[0]


def _is_generic(local_part: str) -> bool:
    """no-reply, do_not_reply, careers.notifications: an address that names no company."""
    return all(w in GENERIC_NAME_WORDS for w in re.split(r"[^a-z]+", local_part) if w)


def _clean_display_name(name: str) -> str:
    return " ".join(w for w in re.split(r"[\s\-|@,]+", name) if w and w.lower() not in GENERIC_NAME_WORDS)


def classify(sender: str, subject: str, body: str) -> Classification:
    subject_l, body_l = subject.lower(), body.lower()
    scores: dict[EmailType, float] = {}
    hits: dict[EmailType, int] = {}
    for kind, (phrases, weight) in RULES.items():
        # A phrase in the subject is a stronger signal than one buried in the body.
        n = sum(2 if p in subject_l else 1 for p in phrases if p in subject_l or p in body_l)
        if n:
            hits[kind], scores[kind] = n, n * weight
    if not scores:
        return Classification(T.not_job, 0.9)

    ranked = sorted(scores, key=lambda k: scores[k], reverse=True)
    best = ranked[0]
    score = 0.55 + 0.2 * hits[best]
    if _is_ats(_split_sender(sender)[2]):
        score += 0.1
    if len(ranked) > 1 and scores[ranked[1]] >= 0.6 * scores[best]:
        score -= 0.2  # two types nearly tied: not sure which one it is
    return Classification(best, round(max(0.0, min(1.0, score)), 3))


def company_score(company: str, sender: str, subject: str, body: str) -> float:
    """How strongly this email points at `company`, 0..1."""
    target = _norm(company)
    if not target:
        return 0.0
    name, local, domain = _split_sender(sender)
    scores = [fuzz.token_set_ratio(target, _norm(_clean_display_name(name))) / 100]
    if root := _domain_root(domain):
        scores.append(fuzz.ratio(target.replace(" ", ""), root) / 100)
    if _is_ats(domain) and not _is_generic(local):
        scores.append(fuzz.ratio(target.replace(" ", ""), local) / 100 * 0.9)  # pwc@myworkday.com
    # Whole-word mention only: a short name like "Ion" must not match inside "application".
    pattern = rf"\b{re.escape(target)}\b"
    if re.search(pattern, _norm(subject)):
        scores.append(1.0)
    elif re.search(pattern, _norm(body)):
        scores.append(0.85)
    return max(scores)


_NAME = r"([A-Z][\w&.'\-]*(?:\s+[A-Z][\w&.'\-]*){0,3})"  # 1-4 capitalised words
_COMPANY_PATTERNS = [
    re.compile(
        r"(?:applying|application|applied|interest)\s+(?:to|at|with|in)\s+([A-Z][\w&.'\- ]{1,60}?)"
        r"(?:\s+for\b|\s+-|[!.,:|()]|$)",
        re.M,
    ),
    re.compile(_NAME + r"\s+(?:has invited you|is inviting you)"),
    re.compile(r"(?:^|\s)(?:at|from|join)\s+" + _NAME + r"(?=[!.,:|]|\s*$)", re.M),
]
_TITLE = r"((?:[A-Z][\w/&()+.\-]* ?){1,8})"  # roles are written in Title Case: "Backend Developer Intern"
_ROLE_PATTERNS = [
    re.compile(r"\bfor (?:the |our )?" + _TITLE + r" ?(?:position|role|opening)\b"),
    re.compile(r"(?:[Aa]pplication|[Aa]pplying|[Aa]pplied) for (?:the |our )?" + _TITLE),
    re.compile(r"(?i:role|position|job title):[ \t]*([^\n]{3,80})"),
]


def extract(sender: str, subject: str, body: str) -> Extracted:
    """Best guess at company and role, for creating a new application from an email."""
    name, local, domain = _split_sender(sender)
    company, cscore = None, 0.0
    for pattern in _COMPANY_PATTERNS:
        if m := pattern.search(subject) or pattern.search(body[:1500]):
            company, cscore = m.group(1).strip(" .-"), 0.95 if pattern.search(subject) else 0.85
            break
    if company is None and (display := _clean_display_name(name)):
        company, cscore = display, 0.9
    if company is None and (root := _domain_root(domain)):
        company, cscore = root.capitalize(), 0.8
    if company is None and _is_ats(domain) and not _is_generic(local):
        company, cscore = local.capitalize(), 0.7

    role = None
    for pattern in _ROLE_PATTERNS:
        if m := pattern.search(subject) or pattern.search(body[:1500]):
            role = m.group(1).strip(" .-")
            break
    return Extracted(company, cscore, role)
