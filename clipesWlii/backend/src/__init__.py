"""ClipesWill Backend — Motor 100% gratuito e local de cortes virais."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path


def _configure_system_ca_trust() -> None:
    """Integra os certificados confiáveis do Keychain do macOS (ex: Zscaler corporativo) ao Python, httpx e FFmpeg."""
    try:
        import truststore
        truststore.inject_into_ssl()
    except Exception:
        pass

    if sys.platform == "darwin" and not os.environ.get("SSL_CERT_FILE"):
        ca_pem = Path(__file__).resolve().parent.parent.parent / "data" / "macos_system_ca.pem"
        try:
            ca_pem.parent.mkdir(parents=True, exist_ok=True)
            keychains = [
                p
                for p in (
                    "/System/Library/Keychains/SystemRootCertificates.keychain",
                    "/Library/Keychains/System.keychain",
                )
                if Path(p).exists()
            ]
            if keychains:
                res = subprocess.run(
                    ["/usr/bin/security", "find-certificate", "-a", "-p", *keychains],
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                if res.returncode == 0 and "BEGIN CERTIFICATE" in res.stdout:
                    ca_pem.write_text(res.stdout, encoding="utf-8")
                    os.environ["SSL_CERT_FILE"] = str(ca_pem)
                    os.environ["REQUESTS_CA_BUNDLE"] = str(ca_pem)
                    os.environ["CURL_CA_BUNDLE"] = str(ca_pem)
        except Exception:
            pass


_configure_system_ca_trust()
