package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// getTimeContext returns the current date and time for the assistant
func getTimeContext() string {
	now := time.Now()
	return fmt.Sprintf("Current date and time: %s", now.Format("Monday, January 2, 2006 at 3:04 PM MST"))
}

// needsWebSearch checks if the query likely needs web search for current information
func needsWebSearch(query string) bool {
	query = strings.ToLower(query)

	// Keywords that suggest need for current/real-time information
	searchTriggers := []string{
		"current", "today", "now", "latest", "recent", "news",
		"who is the", "what is the", "where is",
		"president", "prime minister", "ceo", "leader",
		"weather", "stock", "price", "score",
		"happened", "happening", "going on",
		"search", "look up", "find out", "google",
		"2024", "2025",
		"capital of", "population of",
	}

	for _, trigger := range searchTriggers {
		if strings.Contains(query, trigger) {
			return true
		}
	}

	return false
}

// extractSearchQuery extracts a search query from user input
func extractSearchQuery(input string) string {
	input = strings.TrimSpace(input)

	// Remove common question prefixes
	prefixes := []string{
		"can you search for",
		"can you look up",
		"search for",
		"look up",
		"find out",
		"tell me about",
		"what is",
		"who is",
		"where is",
		"when is",
	}

	lower := strings.ToLower(input)
	for _, prefix := range prefixes {
		if strings.HasPrefix(lower, prefix) {
			return strings.TrimSpace(input[len(prefix):])
		}
	}

	return input
}

// GroqCompoundResponse represents the response from Groq's compound model
type GroqCompoundResponse struct {
	ID      string `json:"id"`
	Choices []struct {
		Message struct {
			Role          string          `json:"role"`
			Content       string          `json:"content"`
			Reasoning     string          `json:"reasoning,omitempty"`
			ExecutedTools json.RawMessage `json:"executed_tools,omitempty"`
		} `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
		Type    string `json:"type"`
	} `json:"error,omitempty"`
}

// webSearchGroq uses Groq's compound model with built-in Tavily-powered web search
func webSearchGroq(query string) (string, error) {
	fmt.Printf("[WebSearch] Using Groq compound model for: %s\n", query)

	requestBody := map[string]interface{}{
		"model": "compound-beta",
		"messages": []map[string]string{
			{
				"role":    "user",
				"content": query,
			},
		},
	}

	jsonData, err := json.Marshal(requestBody)
	if err != nil {
		return "", fmt.Errorf("failed to marshal request: %w", err)
	}

	req, err := http.NewRequest("POST", "https://api.groq.com/openai/v1/chat/completions", bytes.NewBuffer(jsonData))
	if err != nil {
		return "", fmt.Errorf("failed to create request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+getAPIKey())

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("failed to read response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		fmt.Printf("[WebSearch] Groq API error: %s\n", string(body))
		return "", fmt.Errorf("API error: %s", resp.Status)
	}

	var groqResp GroqCompoundResponse
	if err := json.Unmarshal(body, &groqResp); err != nil {
		fmt.Printf("[WebSearch] Parse error, raw response: %s\n", string(body))
		return "", fmt.Errorf("failed to parse response: %w", err)
	}

	if groqResp.Error != nil {
		return "", fmt.Errorf("Groq error: %s", groqResp.Error.Message)
	}

	if len(groqResp.Choices) == 0 {
		return "", fmt.Errorf("no response from Groq")
	}

	content := groqResp.Choices[0].Message.Content
	fmt.Printf("[WebSearch] Got response: %s\n", truncateString(content, 200))

	// Log executed tools for debugging
	if len(groqResp.Choices[0].Message.ExecutedTools) > 0 {
		fmt.Printf("[WebSearch] Executed tools: %s\n", string(groqResp.Choices[0].Message.ExecutedTools))
	}

	return content, nil
}

// webSearch is the main search function - uses Groq compound model
func webSearch(query string) string {
	result, err := webSearchGroq(query)
	if err != nil {
		fmt.Printf("[WebSearch] Error: %v\n", err)
		return ""
	}
	return result
}

// truncateString truncates a string to maxLen characters
func truncateString(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "..."
}

// cleanText removes extra whitespace and normalizes text
func cleanText(text string) string {
	// Remove multiple spaces
	space := regexp.MustCompile(`\s+`)
	text = space.ReplaceAllString(text, " ")
	return strings.TrimSpace(text)
}

// EmotionResult holds the detected emotion and cleaned text
type EmotionResult struct {
	Emotion string
	Text    string
}

// detectEmotion analyzes text to determine appropriate emotion for the face
// It first checks for explicit emotion tags like [emotion:happy] or [laugh]
// Returns both the emotion and the cleaned text (without emotion tags)
func detectEmotion(text string) EmotionResult {
	lower := strings.ToLower(text)
	cleanedText := text

	// Check for explicit emotion tag first: [emotion:happy], [emotion:sad], etc.
	emotionTagRegex := regexp.MustCompile(`\[emotion:(\w+)\]`)
	if match := emotionTagRegex.FindStringSubmatch(lower); match != nil {
		emotion := match[1]
		cleanedText = emotionTagRegex.ReplaceAllString(text, "")
		cleanedText = strings.TrimSpace(cleanedText)

		// Map to valid emotions
		validEmotions := map[string]bool{
			"neutral": true, "happy": true, "excited": true, "curious": true,
			"thinking": true, "sad": true, "concerned": true, "love": true,
			"laughing": true, "giggling": true, "confused": true, "surprised": true,
			"sweating": true, "sleeping": true, "angry": true, "shy": true,
		}
		if validEmotions[emotion] {
			return EmotionResult{Emotion: emotion, Text: cleanedText}
		}
	}

	// Check for vocal cue tags
	vocalCues := map[string]string{
		"[laugh]":    "laughing",
		"[laughs]":   "laughing",
		"[laughing]": "laughing",
		"[chuckle]":  "giggling",
		"[giggle]":   "giggling",
		"[giggles]":  "giggling",
		"[gasp]":     "surprised",
		"[gasps]":    "surprised",
		"[sigh]":     "sad",
		"[sighs]":    "sad",
		"[hmm]":      "thinking",
		"[hmmm]":     "thinking",
		"[blush]":    "shy",
		"[nervous]":  "sweating",
		"[confused]": "confused",
		"[love]":     "love",
		"[heart]":    "love",
		"[worried]":  "concerned",
		"[angry]":    "angry",
		"[excited]":  "excited",
		"[curious]":  "curious",
		"[happy]":    "happy",
		"[sad]":      "sad",
		"[yawn]":     "sleeping",
		"[sleepy]":   "sleeping",
	}

	for cue, emotion := range vocalCues {
		if strings.Contains(lower, cue) {
			cleanedText = regexp.MustCompile(`(?i)`+regexp.QuoteMeta(cue)).ReplaceAllString(cleanedText, "")
			cleanedText = strings.TrimSpace(cleanedText)
			return EmotionResult{Emotion: emotion, Text: cleanedText}
		}
	}

	// Check for emotional keywords and phrases
	// Laughing/giggling
	if strings.Contains(lower, "haha") || strings.Contains(lower, "hehe") ||
		strings.Contains(lower, "lol") || strings.Contains(lower, "ha ha") {
		return EmotionResult{Emotion: "laughing", Text: cleanedText}
	}

	// Love
	loveWords := []string{"love you", "adore", "so sweet", "aww", "adorable"}
	for _, word := range loveWords {
		if strings.Contains(lower, word) {
			return EmotionResult{Emotion: "love", Text: cleanedText}
		}
	}

	// Surprised/excited
	if strings.Contains(lower, "wow") || strings.Contains(lower, "amazing") ||
		strings.Contains(lower, "incredible") || strings.Contains(lower, "no way") ||
		strings.Contains(lower, "oh my") {
		return EmotionResult{Emotion: "surprised", Text: cleanedText}
	}

	// Confused
	confusedWords := []string{"i'm not sure", "not quite sure", "confusing", "that's strange",
		"unclear", "hard to say", "don't understand", "huh?"}
	for _, word := range confusedWords {
		if strings.Contains(lower, word) {
			return EmotionResult{Emotion: "confused", Text: cleanedText}
		}
	}

	// Sweating/nervous
	nervousWords := []string{"oh no", "uh oh", "oops", "mistake", "my bad", "embarrass",
		"awkward", "nervous", "tough question"}
	for _, word := range nervousWords {
		if strings.Contains(lower, word) {
			return EmotionResult{Emotion: "sweating", Text: cleanedText}
		}
	}

	// Sad/concerned
	sadWords := []string{"sorry to hear", "that's sad", "unfortunately", "i'm sorry",
		"poor", "sympathy", "my condolences", "heartbreaking"}
	for _, word := range sadWords {
		if strings.Contains(lower, word) {
			return EmotionResult{Emotion: "sad", Text: cleanedText}
		}
	}

	// Excited
	excitedWords := []string{"exciting", "can't wait", "so cool", "awesome", "fantastic",
		"absolutely", "definitely", "yes!", "oh!", "great news"}
	for _, word := range excitedWords {
		if strings.Contains(lower, word) {
			return EmotionResult{Emotion: "excited", Text: cleanedText}
		}
	}

	// Happy
	happyWords := []string{"happy", "glad", "wonderful", "perfect", "nice", "love it",
		"great", "good to see", "pleasure", "delighted"}
	for _, word := range happyWords {
		if strings.Contains(lower, word) {
			return EmotionResult{Emotion: "happy", Text: cleanedText}
		}
	}

	// Curious/thinking
	curiousWords := []string{"interesting", "hmm", "wonder", "think about", "what if",
		"curious", "intriguing", "that's a good question"}
	for _, word := range curiousWords {
		if strings.Contains(lower, word) {
			return EmotionResult{Emotion: "curious", Text: cleanedText}
		}
	}

	// Shy
	if strings.Contains(lower, "blush") || strings.Contains(lower, "flattered") ||
		strings.Contains(lower, "too kind") {
		return EmotionResult{Emotion: "shy", Text: cleanedText}
	}

	// Questions often mean curious
	if strings.HasSuffix(strings.TrimSpace(text), "?") {
		return EmotionResult{Emotion: "curious", Text: cleanedText}
	}

	// Count exclamation marks for excitement
	exclamCount := strings.Count(text, "!")
	if exclamCount >= 2 {
		return EmotionResult{Emotion: "excited", Text: cleanedText}
	}

	// Default to happy/friendly
	return EmotionResult{Emotion: "happy", Text: cleanedText}
}
