"""
Provider-agnostic LLM facade used by all agents.

Set LLM_PROVIDER=ollama (default) to use a local Ollama model, no API key
needed. Set LLM_PROVIDER=openai to use OpenAI's API instead (requires
OPENAI_API_KEY). Agents only ever call `llm_service.generate_json(...)` /
`llm_service.generate(...)` and don't need to know which provider is active.
"""
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.services.ollama_service import ollama_service, OllamaConnectionError


class LLMService:
    def __init__(self):
        self.provider = settings.LLM_PROVIDER

    async def generate(self, prompt: str, system: Optional[str] = None) -> str:
        if self.provider == "ollama":
            return await ollama_service.generate(prompt, system=system)
        elif self.provider == "openai":
            return await self._openai_generate(prompt, system=system)
        raise ValueError(f"Unknown LLM_PROVIDER: {self.provider}")

    async def generate_json(self, prompt: str, system: Optional[str] = None) -> Dict[str, Any]:
        if self.provider == "ollama":
            return await ollama_service.generate_json(prompt, system=system)
        elif self.provider == "openai":
            return await self._openai_generate_json(prompt, system=system)
        raise ValueError(f"Unknown LLM_PROVIDER: {self.provider}")

    async def chat(self, messages: List[Dict[str, str]], system: Optional[str] = None) -> str:
        if self.provider == "ollama":
            return await ollama_service.chat(messages, system=system)
        elif self.provider == "openai":
            return await self._openai_chat(messages, system=system)
        raise ValueError(f"Unknown LLM_PROVIDER: {self.provider}")

    async def health_check(self) -> Dict[str, Any]:
        if self.provider == "ollama":
            return await ollama_service.health_check()
        return {"reachable": bool(settings.OPENAI_API_KEY), "provider": "openai"}

    # --- OpenAI fallback path (optional, only used if LLM_PROVIDER=openai) ---
    async def _openai_generate(self, prompt: str, system: Optional[str] = None) -> str:
        try:
            from openai import AsyncOpenAI
        except ImportError as exc:
            raise RuntimeError("openai package not installed; add it to requirements.txt") from exc

        client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        resp = await client.chat.completions.create(model=settings.OPENAI_MODEL, messages=messages)
        return resp.choices[0].message.content or ""

    async def _openai_generate_json(self, prompt: str, system: Optional[str] = None) -> Dict[str, Any]:
        import json
        raw = await self._openai_generate(
            prompt, system=(system or "") + "\nRespond with ONLY valid JSON."
        )
        return json.loads(raw)

    async def _openai_chat(self, messages: List[Dict[str, str]], system: Optional[str] = None) -> str:
        try:
            from openai import AsyncOpenAI
        except ImportError as exc:
            raise RuntimeError("openai package not installed; add it to requirements.txt") from exc

        client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        payload_messages: List[Dict[str, str]] = []
        if system:
            payload_messages.append({"role": "system", "content": system})
        for msg in messages:
            if msg.get("content"):
                payload_messages.append({"role": msg.get("role", "user"), "content": msg["content"]})
        resp = await client.chat.completions.create(model=settings.OPENAI_MODEL, messages=payload_messages)
        return resp.choices[0].message.content or ""


llm_service = LLMService()

__all__ = ["llm_service", "LLMService", "OllamaConnectionError"]
