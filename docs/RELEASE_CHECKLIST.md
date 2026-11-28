# Release checklist

Fill Owner and Status during release review. Status may be set to the team's chosen tracking value; blanks are intentionally left for assignment.

## Backend

| item | owner | status |
|---|---|---|
| Confirm production secrets are provided through the deployment secret manager/environment and are not committed or baked into images. | | |
| Document PostgreSQL backup schedule/retention and complete a restore test. | | |
| Document and rehearse rollback steps for the backend release and database changes. | | |
| Audit logs for credentials/tokens and private game data, including hands and draw-pile order; verify none are logged. | | |
| Wire deployment readiness checks to `GET /ready`; verify ready and dependency-failure responses. | | |

## Mobile

| item | owner | status |
|---|---|---|
| Confirm EAS `development`, `preview`, and `production` build profiles are configured for the intended release workflow. | | |
| Supply and verify app version and platform build numbers before creating release builds. | | |
| Complete the manual multi-device test plan on target iOS and Android devices; record a crash-free pass. | | |
| Replace all owner-supplied app configuration placeholders (display name, bundle identifiers, and icon assets) before building. | | |

## Data

| item | owner | status |
|---|---|---|
| Confirm user identifier (`userId`) handling and storage. | | |
| Confirm display-name handling and storage. | | |
| Confirm virtual balance handling and storage. | | |
| Confirm game-results handling and storage. | | |
| Confirm room-points handling and storage. | | |

## VERIFY in official documentation

| item | owner | status |
|---|---|---|
| VERIFY in official documentation — store account requirements | | |
| VERIFY in official documentation — privacy policy and data-safety forms | | |
| VERIFY in official documentation — age rating | | |
| VERIFY in official documentation — policies for apps with virtual coins and card games | | |
| VERIFY in official documentation — regional gambling regulation if coins ever become purchasable or cashable | | |
