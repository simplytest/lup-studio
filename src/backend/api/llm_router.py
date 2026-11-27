from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.db.connection import get_db
from src.backend.models.auth_dto import UserResponse
from src.backend.models.llm_dto import (
    LlmCompleteRequest,
    LlmCompleteResponse,
    LlmTestRequest,
    LlmTestResponse,
)
from src.backend.services.llm_gateway import LlmGateway
from src.backend.services.llm_providers import LlmProviderError, build_provider

router = APIRouter(prefix="/api/v1/llm", tags=["LLM"])


@router.post("/complete", response_model=LlmCompleteResponse)
def llm_complete(
    req: LlmCompleteRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Führt einen Prompt mit dem bevorzugten LLM-Provider aus."""
    try:
        provider = LlmGateway.get_provider(db, current_user.id)
        text = provider.complete(req.prompt, req.json_schema)
    except LlmProviderError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    return LlmCompleteResponse(text=text, provider=provider.name, model=provider.model_name())


@router.post("/test", response_model=LlmTestResponse)
def llm_test(
    req: LlmTestRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Testet die Erreichbarkeit eines Providers und liefert dessen Modelle.

    Ohne `provider`/`config` werden die gespeicherten Benutzereinstellungen genutzt.
    """
    if req.provider:
        provider_name = req.provider.strip().lower()
        config = {k: v for k, v in (req.config or {}).items() if v not in (None, "")}
    else:
        resolved = LlmGateway.resolve_config(db, current_user.id)
        provider_name = resolved["provider"]
        config = resolved["config"]

    try:
        provider = build_provider(provider_name, config)
    except LlmProviderError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not provider.is_configured():
        return LlmTestResponse(
            ok=False,
            provider=provider.name,
            label=provider.label,
            model=provider.model_name(),
            models=[],
            message=f"Kein API-Key für {provider.label} hinterlegt.",
        )

    try:
        models = provider.list_models()
    except LlmProviderError as exc:
        return LlmTestResponse(
            ok=False,
            provider=provider.name,
            label=provider.label,
            model=provider.model_name(),
            models=[],
            message=str(exc),
        )

    suffix = f" – {len(models)} Modell(e) verfügbar." if models else "."
    return LlmTestResponse(
        ok=True,
        provider=provider.name,
        label=provider.label,
        model=provider.model_name(),
        models=models,
        message=f"{provider.label} erreichbar{suffix}",
    )
