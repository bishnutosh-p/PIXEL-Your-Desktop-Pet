# Desktop Pet (Local Voice Assistant)

A local-first desktop pet / voice assistant designed for Raspberry Pi Zero 2 W, but can be developed and tested on any machine. The goal is to build a small, Alexa/Google Home–style assistant with personality and visual feedback.

## Features (Current)

- **Go backend server** (HTTP API + WebSocket) with function-driven state machine
- **Minimal web UI** (HTML/Canvas/JS) for animated pet face
- **States:** idle, thinking, listening, asleep, blinking, speaking
- **Automatic behaviors:** blinks every 5 seconds, sleeps after 60 seconds of inactivity
- **WebSocket:** real-time state/emotion updates to UI
- **API:** change pet state via POST request

## Getting Started

1. **Install Go 1.21+**
2. **Run the backend:**
   ```sh
   cd cmd/pet-backend
   go run main.go
   ```
3. **Open your browser:** http://localhost:8080

## API Usage

- **Get current state:**
  ```sh
  curl http://localhost:8080/api/state
  ```
- **Set state (idle, thinking, listening, asleep, blinking, speaking):**
  ```sh
  curl -X POST http://localhost:8080/api/state -d '{"state":"speaking","emotion":"neutral"}'
  ```

## Project Structure

```
cmd/pet-backend/      # Go backend server (main.go, go.mod)
web-ui/               # Static web UI (index.html, main.js)
.github/              # Project instructions
README.md             # This file
```

## Architecture

```
[Go Backend :8080]
    ├── /api/state      GET/POST state
    ├── /ws             WebSocket (state/emotion updates)
    └── /*              Static files (web-ui)

[Web UI]
    └── Connects via WebSocket, renders animated face
```

## Next Steps

- Integrate cloud STT (Google Speech-to-Text)
- Integrate Google Gemini LLM API
- Integrate cloud TTS (Google Text-to-Speech)
- Add audio recording/playback (mic, speaker)
- Connect to hardware (AMOLED display, button) on Raspberry Pi

## Hardware (Future)

- Raspberry Pi Zero 2 W
- USB or I2S MEMS microphone
- I2S speaker amplifier (e.g., MAX98357A)
- Small SPI AMOLED/OLED display
- Push-to-talk button

---

This is an MVP scaffold. Hardware and cloud features can be added incrementally.
