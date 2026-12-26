# Security Policy

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

If you discover a potential security vulnerability in **RevOps Blueprint** or its live deployment at [https://blueprint.clocktower6.com/](https://blueprint.clocktower6.com/), please report it privately using one of the following channels:

1. **GitHub Private Vulnerability Reporting** *(preferred once enabled on this repository)*: Use the **Security → Advisories → Report a vulnerability** button in this repository.
2. **Direct Contact**: Reach out via the contact channels listed at **[https://clocktower6.com/](https://clocktower6.com/)** with the subject line `"Security Report: RevOps Blueprint"`.

### What to Include

To help us investigate and remediate quickly, please include:

- A clear description of the issue and potential impact.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Affected URL, release version (e.g., `v1.0.0`), or commit hash.

We aim to acknowledge responsible reports promptly and will coordinate remediation and disclosure as appropriate.

---

## Supported Versions

| Version | Status | Security Updates |
|---|---|---|
| `1.0.x` (Production) | Live at `https://blueprint.clocktower6.com/` | Supported |
| Pre-release / Feature branches | Unreleased development | Best-effort prior to release |

---

## Scope & Architecture Notes

- **Production (`v1.0.0`)**: Runs as a static client-side web application with browser `localStorage` persistence and no backend database or user accounts. All imported JSON files undergo runtime structural validation before entering application state.
- **User Data Responsibility**: Because `v1.0.0` stores projects locally in browser storage, avoid entering secrets, API keys, or sensitive personal/customer data into diagrams on shared devices.
- **No Sensitive Credentials in Repository**: This repository does not contain production API keys, access tokens, or private configuration values. Any future server-side integrations are isolated to server-side functions with strict environment-variable secret management and access controls.
