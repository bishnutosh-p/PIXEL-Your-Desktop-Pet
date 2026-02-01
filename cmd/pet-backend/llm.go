package main

import (
	"fmt"
	"log"
	"os"
)

// LLM provider selection
// Set LLM_PROVIDER env var to "gemini" or "groq" (default: groq)

func callLLM(userMessage string) (string, error) {
	provider := os.Getenv("LLM_PROVIDER")
	if provider == "" {
		provider = "groq" // default to Groq (better free tier)
	}

	switch provider {
	case "gemini":
		log.Println("Using Gemini LLM")
		return callGemini(userMessage)
	case "groq":
		log.Println("Using Groq LLM")
		return callGroq(userMessage)
	default:
		return "", fmt.Errorf("unknown LLM provider: %s", provider)
	}
}
