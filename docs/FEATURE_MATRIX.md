# Feature matrix

Everyone is a visitor. "Code" means the access code is required. Status: F-01 to F-22 **built** and tested against stand-in providers. Real providers are **still open**.

| Feature | Requirements | Screen | Endpoint | Access | Planned tests |
| --- | --- | --- | --- | --- | --- |
| F-01 Landing | REQ-001, REQ-021 | Landing | none | Open | Visual, links, FAQ, no "demo" wording |
| F-02 Terms | REQ-002 | Terms | none | Open | Continue disabled until ticked; remembered |
| F-03 Key entry | REQ-003, REQ-019 | Setup | none | Open | Prefix detection, manual choice, empty fields |
| F-04 Scan | REQ-004, REQ-005, REQ-006, REQ-019 | Scan, Results | scan | Visitor key | Each status; no image call made; cancel |
| F-05 Page locking | REQ-007, REQ-008 | Results, Workspace | none | Open | Locked reasons; warning; status updates after a run |
| F-06 Text test | REQ-009 | Workspace | test/text | Visitor key | Success, truncated, each error |
| F-07 Image analysis | REQ-010 | Workspace | test/vision | Visitor key | Wrong type, too large, fake file type, success |
| F-08 Image generation | REQ-011 | Workspace | test/image | Visitor key | Success, download, paid plan, blocked |
| F-09 Judge | REQ-012, REQ-013, REQ-014 | Workspace | access, judge | Code | No model name sent; bad JSON; wrong code; prompt injection |
| F-10 Helper | REQ-014, REQ-015 | Setup | access, helper | Code | Written answers need no code; out-of-date note |
| F-11 Key safety | REQ-016, REQ-017 | all | all | n/a | Key absent from logs, responses, storage and bundle |
| F-12 Errors | REQ-018 | all | all | n/a | One test per error code |
| F-13 Protection | REQ-020 | none | all | n/a | Limits, body size, unknown fields, headers |
| F-14 Session controls | REQ-022, REQ-025 | Workspace, More sheet | none | Open | Clear wipes the key; Back works |
| F-15 Waking state | REQ-023 | all | health | Open | Delayed health; no automatic provider retry |
| F-16 Accessibility | REQ-024, REQ-021 | all | none | Open | Automated check, keyboard journey |
| F-17 CI and image | REQ-026, REQ-027 | none | none | n/a | Workflow lint, container smoke test |
| F-18 Conversation | REQ-028 | Conversation page | `POST /api/v1/test/chat` | Visitor key | Unit, browser |
| F-19 Error panel | REQ-029 | Setup and test pages | `calls` in scan and test replies | n/a | Unit, browser |
| F-20 Audio | REQ-030 | Audio page | `POST /api/v1/test/speech`, `/test/listen` | Visitor key | Unit, browser |
| F-21 Model list | REQ-031 | Setup | `POST /api/v1/models` | Visitor key | Unit, browser |
| F-22 Any provider | REQ-032, REQ-033 | Setup | `POST /api/v1/test/any` | Visitor key | Unit, browser |
