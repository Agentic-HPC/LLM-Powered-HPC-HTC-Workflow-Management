from app.core.config import Settings


def test_ollama_model_can_be_overridden_from_environment(monkeypatch):
    monkeypatch.setenv("OLLAMA_MODEL", "test-model")

    settings = Settings(_env_file=None)

    assert settings.OLLAMA_MODEL == "test-model"


def test_ollama_timeout_can_be_overridden_from_environment(monkeypatch):
    monkeypatch.setenv("OLLAMA_TIMEOUT_SECONDS", "45")

    settings = Settings(_env_file=None)

    assert settings.OLLAMA_TIMEOUT_SECONDS == 45


def test_boolean_environment_setting_is_parsed(monkeypatch):
    monkeypatch.setenv("DEBUG", "false")

    settings = Settings(_env_file=None)

    assert settings.DEBUG is False
