# Desktop Pet Project

## Tech Stack
- **Backend:** Go 1.21+, chi router, gorilla/websocket
- **Frontend:** HTML5 Canvas, vanilla JS
- **Served on:** localhost:8080

## States
- idle, thinking, listening, asleep, blinking, speaking

## Running
```sh
cd cmd/pet-backend
go run main.go
```
Open http://localhost:8080

## API
- GET /api/state
- POST /api/state (JSON: {"state": "...", "emotion": "..."})
- WS /ws (real-time updates)

## Execution Guidelines
- Work through each checklist item systematically.
- Keep communication concise and focused.
- Follow development best practices.
