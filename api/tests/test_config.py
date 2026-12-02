import base64

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from pydantic import ValidationError

from app.config import Settings


@pytest.mark.parametrize("url", ["https://test-ref.supabase.co", "https://test-ref.supabase.co/"])
def test_auth_urls_derive_from_the_project_url(url: str) -> None:
    settings = Settings(supabase_url=url, _env_file=None)
    assert settings.jwt_issuer == "https://test-ref.supabase.co/auth/v1"
    assert settings.jwks_url == "https://test-ref.supabase.co/auth/v1/.well-known/jwks.json"


def test_project_url_comes_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://env-ref.supabase.co")
    assert Settings(_env_file=None).jwt_issuer == "https://env-ref.supabase.co/auth/v1"


def test_missing_project_url_fails_at_startup(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    with pytest.raises(ValidationError, match="supabase_url"):
        Settings(_env_file=None)


@pytest.mark.parametrize(
    "url",
    [
        "https://test-ref.supabase.co/auth/v1",
        "test-ref.supabase.co",
        "https://test-ref.supabase.co/?x=1",
        "https://test-ref.supabase.co/#frag",
        "https://user:pw@test-ref.supabase.co",
    ],
)
def test_project_url_must_be_the_bare_project_url(url: str) -> None:
    with pytest.raises(ValidationError):
        Settings(supabase_url=url, _env_file=None)


def test_cors_origins_default_to_none() -> None:
    assert Settings(supabase_url="https://test-ref.supabase.co", _env_file=None).cors_origins == []


def test_cors_origins_come_from_a_json_list(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://env-ref.supabase.co")
    monkeypatch.setenv("CORS_ORIGINS", '["http://localhost:5173", "https://app.example.com"]')
    assert Settings(_env_file=None).cors_origins == [
        "http://localhost:5173",
        "https://app.example.com",
    ]


@pytest.mark.parametrize(
    "origin",
    [
        "http://localhost:5173/",
        "http://localhost:5173/app",
        "*",
        "localhost:5173",
        "HTTP://localhost:5173",
        "http://LOCALHOST:5173",
        "ftp://localhost:5173",
        "http://localhost:5173?x=1",
        "http://localhost:5173#top",
        "http://user@localhost:5173",
        " http://localhost:5173",
        "http://localhost:5173 ",
        "http://localhost ",
        "http://localhost:abc",
        "http://localhost:",
        "http://localhost:05173",
        "http://localhost:99999",
        "http://x:80",
        "https://x:443",
    ],
)
def test_cors_origin_must_be_exactly_what_a_browser_sends(origin: str) -> None:
    with pytest.raises(ValidationError, match="CORS_ORIGINS must list browser origins"):
        Settings(supabase_url="https://test-ref.supabase.co", cors_origins=[origin], _env_file=None)


@pytest.mark.parametrize(
    "origin",
    [
        "http://localhost:5173",
        "https://app.example.com",
        "http://127.0.0.1:8000",
        "http://[::1]:5173",
        "https://x:8443",
        # 443 is the default port of https only, so a browser keeps it in an http origin.
        "http://x:443",
    ],
)
def test_cors_origin_accepts_what_a_browser_sends(origin: str) -> None:
    settings = Settings(
        supabase_url="https://test-ref.supabase.co", cors_origins=[origin], _env_file=None
    )
    assert settings.cors_origins == [origin]


def test_empty_worker_connection_and_key_are_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("WORKER_DATABASE_URL", " ")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.worker_database_url is None
    assert settings.supabase_secret_key is None


def test_secret_key_is_hidden_from_repr(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_abc")
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.supabase_secret_key is not None
    assert settings.supabase_secret_key.get_secret_value() == "sb_secret_abc"
    assert "sb_secret_abc" not in repr(settings)


@pytest.mark.parametrize(
    "name", ["JOB_LOCK_TIMEOUT_SECONDS", "WORKER_POLL_SECONDS", "MAX_MATERIAL_BYTES"]
)
def test_worker_limits_must_be_positive(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    monkeypatch.setenv(name, "0")
    with pytest.raises(ValidationError):
        Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)


def test_ai_settings_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("ANTHROPIC_API_KEY", "AI_MODEL_ANALYSIS", "AI_MODEL_LIGHT"):
        monkeypatch.delenv(name, raising=False)
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.anthropic_api_key is None
    assert settings.ai_model_analysis is None
    assert settings.ai_model_light is None
    assert settings.ai_analysis_effort == "medium"
    assert settings.ai_analysis_max_tokens == 64000
    assert settings.ai_timeout_seconds == 180.0
    assert settings.max_analysis_minutes == 6000
    assert settings.max_analysis_scanned_pages == 100
    assert settings.max_analysis_text_chars == 300_000
    assert settings.max_analysis_scan_bytes == 20_971_520


def test_empty_anthropic_key_is_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    monkeypatch.setenv("AI_MODEL_ANALYSIS", " ")
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.anthropic_api_key is None
    assert settings.ai_model_analysis is None


def test_anthropic_key_is_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-secret")
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert "sk-ant-secret" not in repr(settings)
    assert settings.anthropic_api_key is not None
    assert settings.anthropic_api_key.get_secret_value() == "sk-ant-secret"


def test_settings_reject_a_timeout_longer_than_the_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_TIMEOUT_SECONDS", "300")
    monkeypatch.setenv("AI_MAX_RETRIES", "2")
    monkeypatch.setenv("JOB_LOCK_TIMEOUT_SECONDS", "600")
    with pytest.raises(ValidationError, match="JOB_LOCK_TIMEOUT_SECONDS"):
        Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)


def test_timetable_settings_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AI_MODEL_TIMETABLE", raising=False)
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.ai_model_timetable is None
    assert settings.ai_timetable_effort == "low"
    assert settings.ai_timetable_max_tokens == 16000
    assert settings.ai_daily_timetable_limit == 5
    assert settings.max_timetable_image_bytes == 5 * 1024 * 1024 * 3 // 4
    assert settings.max_timetable_pdf_pages == 4


def test_empty_timetable_model_is_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_MODEL_TIMETABLE", "  ")
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.ai_model_timetable is None
    monkeypatch.setenv("AI_MODEL_TIMETABLE", "some-model")
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.ai_model_timetable == "some-model"


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("AI_TIMETABLE_MAX_TOKENS", "0"),
        ("AI_DAILY_TIMETABLE_LIMIT", "-1"),
        ("MAX_TIMETABLE_IMAGE_BYTES", "0"),
        ("MAX_TIMETABLE_PDF_PAGES", "0"),
        ("AI_TIMETABLE_EFFORT", "extreme"),
    ],
)
def test_timetable_limits_are_checked(
    monkeypatch: pytest.MonkeyPatch, name: str, value: str
) -> None:
    monkeypatch.setenv(name, value)
    with pytest.raises(ValidationError):
        Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)


def test_quota_settings_defaults() -> None:
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.ai_daily_generation_limit == 3
    assert settings.ai_quota_timezone == "Asia/Jerusalem"
    assert settings.ai_max_retries == 2
    with pytest.raises(ValidationError, match="ai_quota_timezone"):
        Settings(
            supabase_url="https://test-ref.supabase.co",
            ai_quota_timezone="Mars/Base",
            _env_file=None,
        )
    with pytest.raises(ValidationError):
        Settings(supabase_url="https://test-ref.supabase.co", ai_max_retries=6, _env_file=None)


def test_parallel_analyses_default_and_bounds(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AI_PARALLEL_ANALYSES", raising=False)
    assert (
        Settings(supabase_url="https://test-ref.supabase.co", _env_file=None).ai_parallel_analyses
        == 3
    )
    monkeypatch.setenv("AI_PARALLEL_ANALYSES", "1")
    assert (
        Settings(supabase_url="https://test-ref.supabase.co", _env_file=None).ai_parallel_analyses
        == 1
    )
    for value in ("0", "6"):
        monkeypatch.setenv("AI_PARALLEL_ANALYSES", value)
        with pytest.raises(ValidationError, match="ai_parallel_analyses"):
            Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)


def _vapid_pair() -> tuple[str, str]:
    def b64(raw: bytes) -> str:
        return base64.urlsafe_b64encode(raw).decode().rstrip("=")

    key = ec.generate_private_key(ec.SECP256R1())
    private = b64(key.private_numbers().private_value.to_bytes(32, "big"))
    public = b64(key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))
    return private, public


VAPID_PRIVATE, VAPID_PUBLIC = _vapid_pair()
OTHER_PRIVATE, OTHER_PUBLIC = _vapid_pair()
VAPID_SUBJECT = "mailto:studyflow-dev@example.com"


def _vapid_settings(**values: object) -> Settings:
    return Settings(supabase_url="https://test-ref.supabase.co", _env_file=None, **values)  # type: ignore[arg-type]


def test_push_defaults_to_not_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY", "VAPID_SUBJECT"):
        monkeypatch.delenv(name, raising=False)
    settings = _vapid_settings()
    assert settings.vapid_private_key is None
    assert settings.vapid_public_key is None
    assert settings.vapid_subject is None
    assert settings.push_timeout_seconds == 10
    assert settings.push_grace_minutes == 10
    assert not settings.push_configured


def test_empty_vapid_values_are_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "")
    monkeypatch.setenv("VAPID_PUBLIC_KEY", " ")
    monkeypatch.setenv("VAPID_SUBJECT", "")
    settings = _vapid_settings()
    assert settings.vapid_private_key is None
    assert settings.vapid_public_key is None
    assert not settings.push_configured


@pytest.mark.parametrize("subject", [VAPID_SUBJECT, "https://studyflow.example.com"])
def test_a_full_vapid_pair_configures_push(monkeypatch: pytest.MonkeyPatch, subject: str) -> None:
    monkeypatch.setenv("VAPID_PRIVATE_KEY", VAPID_PRIVATE)
    monkeypatch.setenv("VAPID_PUBLIC_KEY", VAPID_PUBLIC)
    monkeypatch.setenv("VAPID_SUBJECT", subject)
    settings = _vapid_settings()
    assert settings.push_configured
    assert settings.vapid_private_key is not None
    assert settings.vapid_private_key.get_secret_value() == VAPID_PRIVATE
    assert VAPID_PRIVATE not in repr(settings)


@pytest.mark.parametrize(
    "values",
    [
        {"vapid_private_key": VAPID_PRIVATE},
        {"vapid_public_key": VAPID_PUBLIC},
        {"vapid_subject": VAPID_SUBJECT},
        {"vapid_private_key": VAPID_PRIVATE, "vapid_public_key": VAPID_PUBLIC},
        {"vapid_public_key": VAPID_PUBLIC, "vapid_subject": VAPID_SUBJECT},
    ],
)
def test_a_partial_vapid_setting_fails(values: dict[str, str]) -> None:
    with pytest.raises(ValidationError, match="VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY") as info:
        _vapid_settings(**values)
    assert VAPID_PRIVATE not in str(info.value)


@pytest.mark.parametrize(
    ("private", "public"),
    [
        (VAPID_PRIVATE, OTHER_PUBLIC),  # a key from another pair
        (OTHER_PRIVATE, VAPID_PUBLIC),
        (VAPID_PRIVATE[:-2], VAPID_PUBLIC),  # not 32 bytes
        (VAPID_PRIVATE + "AA", VAPID_PUBLIC),
        ("A" * 43, VAPID_PUBLIC),  # zero is not a valid scalar
        ("_" * 43, VAPID_PUBLIC),  # above the group order
        (VAPID_PRIVATE.replace("-", "+").replace("_", "/") + "+", VAPID_PUBLIC),
        (VAPID_PRIVATE, VAPID_PUBLIC[:-1]),
    ],
)
def test_a_vapid_key_that_does_not_match_fails(private: str, public: str) -> None:
    with pytest.raises(ValidationError, match="VAPID") as info:
        _vapid_settings(
            vapid_private_key=private, vapid_public_key=public, vapid_subject=VAPID_SUBJECT
        )
    assert private not in str(info.value)
    assert VAPID_PRIVATE not in str(info.value)


@pytest.mark.parametrize(
    "subject", ["studyflow@example.com", "http://example.com", "mailto:", "https://", "x"]
)
def test_the_vapid_subject_is_mailto_or_https(subject: str) -> None:
    with pytest.raises(ValidationError, match="VAPID_SUBJECT") as info:
        _vapid_settings(
            vapid_private_key=VAPID_PRIVATE, vapid_public_key=VAPID_PUBLIC, vapid_subject=subject
        )
    assert VAPID_PRIVATE not in str(info.value)


@pytest.mark.parametrize("name", ["PUSH_TIMEOUT_SECONDS", "PUSH_GRACE_MINUTES"])
def test_push_limits_must_be_positive(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    monkeypatch.setenv(name, "0")
    with pytest.raises(ValidationError):
        _vapid_settings()


def test_interactive_docs_are_off_by_default() -> None:
    assert Settings(supabase_url="https://test-ref.supabase.co", _env_file=None).api_docs is False
