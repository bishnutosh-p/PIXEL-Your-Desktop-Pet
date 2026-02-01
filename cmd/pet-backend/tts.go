package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
)

// Groq TTS using Orpheus model
// Available voices: autumn, diana, hannah, austin, daniel, troy
// Supports vocal directions: [laugh], [sigh], [chuckle], [cheerful], [sad], etc.

const groqTTSEndpoint = "https://api.groq.com/openai/v1/audio/speech"

type TTSRequest struct {
	Model          string `json:"model"`
	Input          string `json:"input"`
	Voice          string `json:"voice"`
	ResponseFormat string `json:"response_format"`
}

func synthesizeSpeech(text string) ([]byte, error) {
	reqBody := TTSRequest{
		Model:          appConfig.Groq.TTS.Model,
		Input:          text,
		Voice:          appConfig.Groq.TTS.Voice,
		ResponseFormat: "wav",
	}

	jsonData, err := json.Marshal(reqBody)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal request: %w", err)
	}

	req, err := http.NewRequest("POST", groqTTSEndpoint, bytes.NewBuffer(jsonData))
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}

	req.Header.Set("Authorization", "Bearer "+getAPIKey())
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("TTS request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		log.Printf("TTS error response: %s", string(body))
		return nil, fmt.Errorf("TTS API error: %d - %s", resp.StatusCode, string(body))
	}

	audioData, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read audio response: %w", err)
	}

	log.Printf("TTS generated %d bytes of audio", len(audioData))
	return audioData, nil
}
