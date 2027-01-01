---
name: Deployment task
about: Work required to install, verify or hand over VetQ at a clinic
title: "[Deploy] "
labels: deployment
assignees: ""
---

## Clinic / environment

- Clinic name or site:
- Host OS and hardware:
- Target release / commit:

## Task

<!-- e.g. fresh-machine install, service packaging, hardware check, backup restore drill, upgrade rehearsal. -->

## Checklist

- [ ] `npm ci`
- [ ] `npm run setup-tts` (or documented fallback to browser speech synthesis)
- [ ] `npm run build`
- [ ] `npm run create-admin` with a clinic-specific strong password
- [ ] `CLINIC_TZ` set to the clinic timezone in the service environment
- [ ] Kiosk and display devices open the production URL on the LAN host
- [ ] Backup file appears under `<DATA_DIR>/backups/`
- [ ] Restore drill tested on a copy of the database

## Acceptance

<!-- What must be true for this issue to close. -->

## Evidence

<!-- Backup paths, verification notes, anything the clinic signed off on. Do not include credentials. -->
