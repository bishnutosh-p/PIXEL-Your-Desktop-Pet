package main

import (
	"fmt"
	"log"
	"os"
	"strings"

	"gopkg.in/yaml.v3"
)

// AppConfig holds all application configuration
type AppConfig struct {
	Server ServerConfig `yaml:"server"`
	Groq   GroqConfig   `yaml:"groq"`
	Pet    PetConfig    `yaml:"pet"`
	Memory MemoryConfig `yaml:"memory"`
}

type ServerConfig struct {
	Port int `yaml:"port"`
}

type GroqConfig struct {
	APIKey string       `yaml:"api_key"`
	LLM    LLMConfig    `yaml:"llm"`
	STT    STTConfig    `yaml:"stt"`
	TTS    TTSConfig    `yaml:"tts"`
	Search SearchConfig `yaml:"search"`
}

type LLMConfig struct {
	Model       string  `yaml:"model"`
	MaxTokens   int     `yaml:"max_tokens"`
	Temperature float64 `yaml:"temperature"`
}

type STTConfig struct {
	Model string `yaml:"model"`
}

type TTSConfig struct {
	Model string `yaml:"model"`
	Voice string `yaml:"voice"`
}

type SearchConfig struct {
	Model string `yaml:"model"`
}

type PetConfig struct {
	Name         string `yaml:"name"`
	Personality  string `yaml:"personality"`
	WakeWord     string `yaml:"wake_word"`
	SystemPrompt string `yaml:"system_prompt"`
}

type MemoryConfig struct {
	MaxMessages int `yaml:"max_messages"`
}

// Global config instance
var appConfig AppConfig

// loadConfig loads configuration from config.yaml
func loadConfig() error {
	// Try to find config file in current directory or parent
	configPaths := []string{
		"config.yaml",
		"../config.yaml",
		"../../config.yaml",
	}

	var data []byte
	var err error
	var configPath string

	for _, path := range configPaths {
		data, err = os.ReadFile(path)
		if err == nil {
			configPath = path
			break
		}
	}

	if data == nil {
		return fmt.Errorf("config.yaml not found in any of: %v", configPaths)
	}

	log.Printf("Loading config from: %s", configPath)

	if err := yaml.Unmarshal(data, &appConfig); err != nil {
		return fmt.Errorf("failed to parse config: %w", err)
	}

	// Replace {name} placeholder in system prompt
	appConfig.Pet.SystemPrompt = strings.ReplaceAll(
		appConfig.Pet.SystemPrompt,
		"{name}",
		appConfig.Pet.Name,
	)

	// Allow environment variable override for API key (for security)
	if envKey := os.Getenv("GROQ_API_KEY"); envKey != "" {
		appConfig.Groq.APIKey = envKey
		log.Println("Using GROQ_API_KEY from environment variable")
	}

	// Validate required fields
	if appConfig.Groq.APIKey == "" {
		return fmt.Errorf("groq.api_key is required (set in config.yaml or GROQ_API_KEY env var)")
	}

	log.Printf("Config loaded: Pet name=%s, Voice=%s, LLM=%s",
		appConfig.Pet.Name,
		appConfig.Groq.TTS.Voice,
		appConfig.Groq.LLM.Model,
	)

	return nil
}

// Getter functions for backward compatibility
func getPetName() string {
	return appConfig.Pet.Name
}

func getSystemPrompt() string {
	return appConfig.Pet.SystemPrompt
}

func getAPIKey() string {
	return appConfig.Groq.APIKey
}

func getMaxMessages() int {
	return appConfig.Memory.MaxMessages
}
