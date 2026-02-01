package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math/rand"
	"net/http"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{}

// State and emotion struct
type PetState struct {
	State   string `json:"state"`
	Emotion string `json:"emotion"`
}

var (
	currentState   = PetState{State: "idle", Emotion: "neutral"}
	wsClients      = make(map[*websocket.Conn]bool)
	stateBroadcast = make(chan PetState, 8)
	mu             sync.Mutex
	apiStateChange = make(chan PetState, 2)

	// Conversation memory (in-memory, will be DB later)
	conversationHistory = []ChatMessage{}
	historyMu           sync.Mutex
)

func main() {
	// Load configuration
	if err := loadConfig(); err != nil {
		log.Fatalf("Failed to load config: %v", err)
	}

	rand.Seed(time.Now().UnixNano())
	r := chi.NewRouter()

	r.Get("/api/state", getStateHandler)
	r.Post("/api/state", setStateHandler)
	r.Get("/api/config", getConfigHandler)
	r.Post("/api/chat", chatHandler)
	r.Post("/api/transcribe", transcribeHandler)
	r.Post("/api/tts", ttsHandler)
	r.Delete("/api/memory", clearMemoryHandler)
	r.HandleFunc("/ws", wsHandler)
	r.Handle("/*", http.FileServer(http.Dir("../../web-ui")))

	go broadcaster()
	go petStateMachine()

	addr := fmt.Sprintf(":%d", appConfig.Server.Port)
	log.Printf("Backend running on %s", addr)
	http.ListenAndServe(addr, r)
}

func getStateHandler(w http.ResponseWriter, r *http.Request) {
	mu.Lock()
	state := currentState
	mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(state)
}

// getConfigHandler returns public configuration (pet name, wake word)
func getConfigHandler(w http.ResponseWriter, r *http.Request) {
	config := map[string]interface{}{
		"petName":  appConfig.Pet.Name,
		"wakeWord": appConfig.Pet.WakeWord,
		"voice":    appConfig.Groq.TTS.Voice,
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(config)
}

func setStateHandler(w http.ResponseWriter, r *http.Request) {
	var req PetState
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON", http.StatusBadRequest)
		return
	}
	// Validate state
	switch req.State {
	case "idle", "thinking", "listening", "asleep", "blinking", "speaking":
		// ok
	default:
		http.Error(w, "Invalid state", http.StatusBadRequest)
		return
	}
	apiStateChange <- req
	w.WriteHeader(http.StatusOK)
}

func wsHandler(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("WebSocket upgrade error:", err)
		return
	}
	wsClients[conn] = true
	defer func() {
		delete(wsClients, conn)
		conn.Close()
	}()
	// Send initial state
	mu.Lock()
	state := currentState
	mu.Unlock()
	if err := conn.WriteJSON(state); err != nil {
		log.Println("WebSocket initial write error:", err)
		return
	}
	// Keep alive until client disconnects
	for {
		if _, _, err := conn.NextReader(); err != nil {
			break
		}
	}
}

func broadcaster() {
	for state := range stateBroadcast {
		for conn := range wsClients {
			if err := conn.WriteJSON(state); err != nil {
				log.Println("WebSocket broadcast error:", err)
				conn.Close()
				delete(wsClients, conn)
			}
		}
	}
}

// Main pet state machine loop
func petStateMachine() {
	blinkTicker := time.NewTicker(5 * time.Second)
	sleepTimer := time.NewTimer(60 * time.Second)
	for {
		select {
		case req := <-apiStateChange:
			setState(req.State, req.Emotion)
			// Reset sleep timer on user interaction
			if !sleepTimer.Stop() {
				<-sleepTimer.C
			}
			sleepTimer.Reset(60 * time.Second)
		case <-blinkTicker.C:
			doBlink()
		case <-sleepTimer.C:
			setState("asleep", "sleepy")
		}
	}
}

func setState(state, emotion string) {
	mu.Lock()
	currentState.State = state
	if emotion != "" {
		currentState.Emotion = emotion
	}
	s := currentState
	mu.Unlock()
	stateBroadcast <- s
}

func doBlink() {
	// Only blink if not asleep or speaking
	mu.Lock()
	if currentState.State == "asleep" || currentState.State == "speaking" {
		mu.Unlock()
		return
	}
	mu.Unlock()
	setState("blinking", "neutral")
	time.Sleep(200 * time.Millisecond)
	setState("idle", "neutral")
}

// ChatMessage represents a single message in conversation history
type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// ChatRequest is the request body for /api/chat
type ChatRequest struct {
	Message string        `json:"message"`
	History []ChatMessage `json:"history,omitempty"`
}

// ChatResponse is the response body for /api/chat
type ChatResponse struct {
	Reply   string `json:"reply"`
	Emotion string `json:"emotion,omitempty"`
	Error   string `json:"error,omitempty"`
}

// TTSTextRequest is the request body for /api/tts
type TTSTextRequest struct {
	Text string `json:"text"`
}

func chatHandler(w http.ResponseWriter, r *http.Request) {
	var req ChatRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON", http.StatusBadRequest)
		return
	}
	if req.Message == "" {
		http.Error(w, "Message required", http.StatusBadRequest)
		return
	}

	// Get current history
	historyMu.Lock()
	history := make([]ChatMessage, len(conversationHistory))
	copy(history, conversationHistory)
	historyMu.Unlock()

	log.Printf("Chat request with %d history messages", len(history))

	// Transition: listening → thinking → speaking → idle
	setState("listening", "curious")
	time.Sleep(300 * time.Millisecond)
	setState("thinking", "curious")

	// Build context with time and optional web search
	userMessage := req.Message
	var searchContext string

	// Check if we need to do a web search
	if needsWebSearch(req.Message) {
		query := extractSearchQuery(req.Message)
		log.Printf("Performing web search for: %s", query)
		searchResult := webSearch(query)
		if searchResult != "" {
			searchContext = fmt.Sprintf("\n\n[Web Search Results for '%s']\n%s", query, searchResult)
			log.Printf("Search results: %s", searchResult)
		} else {
			log.Printf("Search returned no results")
		}
	}

	// Add time context and search results to the message
	contextualMessage := fmt.Sprintf("[Context: %s]%s\n\nUser: %s",
		getTimeContext(), searchContext, userMessage)

	reply, err := callGroqWithHistory(contextualMessage, history)
	if err != nil {
		log.Println("LLM error:", err)
		setState("idle", "neutral")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(ChatResponse{Error: err.Error()})
		return
	}

	// Store this exchange in history (without the context prefix for cleaner history)
	historyMu.Lock()
	conversationHistory = append(conversationHistory, ChatMessage{Role: "user", Content: req.Message})
	conversationHistory = append(conversationHistory, ChatMessage{Role: "assistant", Content: reply})
	// Trim if too long
	maxMessages := getMaxMessages()
	if len(conversationHistory) > maxMessages {
		conversationHistory = conversationHistory[len(conversationHistory)-maxMessages:]
	}
	historyMu.Unlock()

	// Detect emotion from reply for more expressive face
	emotionResult := detectEmotion(reply)
	cleanedReply := emotionResult.Text
	if cleanedReply == "" {
		cleanedReply = reply
	}
	setState("speaking", emotionResult.Emotion)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(ChatResponse{Reply: cleanedReply, Emotion: emotionResult.Emotion})
}

func clearMemoryHandler(w http.ResponseWriter, r *http.Request) {
	historyMu.Lock()
	conversationHistory = []ChatMessage{}
	historyMu.Unlock()
	log.Println("Conversation memory cleared")
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "cleared"})
}

func transcribeHandler(w http.ResponseWriter, r *http.Request) {
	// Limit upload size to 25MB
	r.ParseMultipartForm(25 << 20)

	file, header, err := r.FormFile("audio")
	if err != nil {
		log.Println("Transcribe error - no audio file:", err)
		http.Error(w, "No audio file provided", http.StatusBadRequest)
		return
	}
	defer file.Close()

	// Read audio data
	audioData, err := io.ReadAll(file)
	if err != nil {
		log.Println("Transcribe error - read failed:", err)
		http.Error(w, "Failed to read audio", http.StatusInternalServerError)
		return
	}

	log.Printf("Received audio: %s, size: %d bytes", header.Filename, len(audioData))

	// Set state to listening
	setState("listening", "curious")

	// Transcribe using Whisper
	text, err := transcribeAudio(audioData, header.Filename)
	if err != nil {
		log.Println("Transcribe error:", err)
		setState("idle", "neutral")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(TranscribeResponse{Error: err.Error()})
		return
	}

	log.Printf("Transcribed: %s", text)
	setState("idle", "neutral")

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(TranscribeResponse{Text: text})
}

func ttsHandler(w http.ResponseWriter, r *http.Request) {
	var req TTSTextRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON", http.StatusBadRequest)
		return
	}
	if req.Text == "" {
		http.Error(w, "Text required", http.StatusBadRequest)
		return
	}

	log.Printf("TTS request: %s", req.Text)
	setState("speaking", "happy")

	audioData, err := synthesizeSpeech(req.Text)
	if err != nil {
		log.Println("TTS error:", err)
		setState("idle", "neutral")
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Return audio as WAV
	w.Header().Set("Content-Type", "audio/wav")
	w.Header().Set("Content-Length", fmt.Sprintf("%d", len(audioData)))
	w.Write(audioData)
}
