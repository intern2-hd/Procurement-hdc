"""Microsoft Entra sign-in helpers for the Flask backend."""

import os

import msal
import requests


GRAPH_ME_URL = (
    "https://graph.microsoft.com/v1.0/me"
    "?$select=id,displayName,mail,userPrincipalName"
)


def _required_setting(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"Required Entra setting is missing: {name}")
    return value


def _create_msal_app() -> msal.ConfidentialClientApplication:
    tenant_id = _required_setting("ENTRA_TENANT_ID")
    client_id = _required_setting("ENTRA_CLIENT_ID")
    client_secret = _required_setting("ENTRA_CLIENT_SECRET")

    return msal.ConfidentialClientApplication(
        client_id=client_id,
        authority=f"https://login.microsoftonline.com/{tenant_id}",
        client_credential=client_secret,
    )


def start_entra_auth_flow() -> dict:
    """Create the Microsoft sign-in URL and the flow data needed for its callback."""
    redirect_uri = _required_setting("ENTRA_REDIRECT_URI")

    flow = _create_msal_app().initiate_auth_code_flow(
        scopes=["User.Read"],
        redirect_uri=redirect_uri,
    )

    if not flow.get("auth_uri") or not flow.get("state"):
        raise RuntimeError("Microsoft did not return a valid sign-in flow.")

    return flow


def redeem_entra_auth_code(flow: dict, auth_response: dict) -> dict:
    """Redeem the callback response. MSAL checks the flow state."""
    return _create_msal_app().acquire_token_by_auth_code_flow(
        auth_code_flow=flow,
        auth_response=auth_response,
    )


def get_entra_user_profile(access_token: str) -> dict:
    """Ask Microsoft Graph for the identity represented by the acquired token."""
    if not access_token:
        raise ValueError("Microsoft did not return an access token.")

    response = requests.get(
        GRAPH_ME_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=15,
    )
    response.raise_for_status()
    return response.json()