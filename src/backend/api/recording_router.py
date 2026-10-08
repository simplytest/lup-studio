from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from typing import List, Dict, Any

from src.backend.services.browser_service import BrowserService
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse

router = APIRouter(prefix="/api/v1/recording", tags=["Recording"])


class BrowserLaunchRequest(BaseModel):
    browser_id: str = Field(default="chrome")
    url: str = Field(default="https://test.k6.io")


@router.get("/browsers", response_model=List[Dict[str, Any]])
def list_browsers():
    """
    Ermittelt alle auf dem System installierten Webbrowser für die Aufzeichnung.
    """
    return BrowserService.get_available_browsers()


@router.post("/launch")
def launch_browser(
    req: BrowserLaunchRequest,
    current_user: UserResponse = Depends(get_current_user)
):
    """
    Startet den gewählten Browser auf dem Host-System mit der Ziel-URL.
    """
    result = BrowserService.launch_browser_for_recording(
        browser_id=req.browser_id,
        url=req.url
    )
    if not result.get("success"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result.get("error", "Browser konnte nicht gestartet werden.")
        )
    return result
