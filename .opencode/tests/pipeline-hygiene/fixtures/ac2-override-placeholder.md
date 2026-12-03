# Fixture AC2 placeholder — an override whose `why:` is the template placeholder (#3304)

Expected reading: exit 1, naming the `apps/ui/...` path. A `<...>` value is INVALID and is
treated as ABSENT (C1 validity rule), so the seeded placeholder fails closed.

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

N/A
**Design override:** apps/ui/src/applications/settings-app/components/SettingsSurface.tsx | why: <why that path carries no user-visible surface>

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC2 | fixture row only | n/a | n/a |
