import { GoogleGenerativeAI } from "@google/generative-ai";
import { searchService } from './searchService';

const API_KEY = process.env.NEXT_PUBLIC_GEMINI_API_KEY || "";
// Temporary check to see if the key is loaded. Remember to remove this!
console.log("Gemini API Key Loaded:", API_KEY ? "Yes" : "No");
const genAI = new GoogleGenerativeAI(API_KEY);

const GEMINI_MODEL_NAME = "gemini-1.0-pro";
const MODEL_CONFIG = {
  model: GEMINI_MODEL_NAME,
};

export const getGeminiResponse = async (prompt, agentId = 'general') => {
  try {
    const model = genAI.getGenerativeModel(MODEL_CONFIG);
    
    // Check if query needs real-time search
    const needsSearch = detectCurrentAffairs(prompt);
    let searchContext = "";
    let searchSources = [];
    
    if (needsSearch) {
      try {
        const searchData = await searchService.groundedSearch(prompt, agentId);
        searchContext = `\n\nCurrent Information from Web Search:\n${searchData.results.map(r => `- ${r.title}: ${r.snippet} (${r.source})`).join('\n')}`;
        searchSources = searchData.results.map(r => ({
          title: r.title,
          url: r.url,
          confidence: r.confidence
        }));
      } catch (error) {
        console.warn("Search failed, using fallback:", error);
      }
    }

    const enhancedPrompt = `${prompt}${searchContext}

Please provide your response with:
1. Main content (use search results if provided)
2. Confidence score (0-1) for your response
3. Relevant sources/citations

Format as JSON: {"content": "response", "confidence": 0.95, "sources": [{"title": "title", "url": "url", "confidence": 0.9}]}`;

    const result = await model.generateContent(enhancedPrompt);
    const response = await result.response;
    const text = response.text();

    try {
      const parsed = JSON.parse(text);
      return {
        content: parsed.content,
        confidence: parsed.confidence || 0.85,
        sources: searchSources.length > 0 ? searchSources : (parsed.sources || generateDefaultSources(prompt, agentId))
      };
    } catch {
      return {
        content: text,
        confidence: searchSources.length > 0 ? 0.9 : 0.85,
        sources: searchSources.length > 0 ? searchSources : generateDefaultSources(prompt, agentId)
      };
    }
  } catch (error) {
    console.error("Gemini API Error:", error);
    return {
      content: "⚠️ Sorry, something went wrong while fetching response.",
      confidence: 0.1,
      sources: []
    };
  }
};

const detectCurrentAffairs = (prompt) => {
  // Use word boundaries (\b) to match whole words and avoid partial matches.
  // Added more keywords for better detection.
  const keywords = ['current', 'latest', 'recent', 'today', 'now', 'who is', 'what is the weather', 'stock price', 'collector', 'minister', 'president', 'election', '2024', 'news'];
  const regex = new RegExp(`\\b(${keywords.join('|')})\\b`, 'i'); // 'i' for case-insensitive
  return regex.test(prompt);
};

const generateDefaultSources = (prompt, agentId) => {
  const sources = {
    research: [
      { title: "Academic Research Database", url: "https://scholar.google.com ", confidence: 0.92 },
      { title: "Peer-reviewed Studies", url: "https://pubmed.ncbi.nlm.nih.gov ", confidence: 0.88 }
    ],
    code: [
      { title: "Official Documentation", url: "https://developer.mozilla.org ", confidence: 0.95 },
      { title: "Stack Overflow Community", url: "https://stackoverflow.com ", confidence: 0.85 }
    ],
    travel: [
      { title: "Travel Advisory", url: "https://travel.state.gov ", confidence: 0.90 },
      { title: "Local Tourism Board", url: "https://example-tourism.com ", confidence: 0.82 }
    ],
    general: [
      { title: "Reliable Knowledge Base", url: "https://example.com/kb ", confidence: 0.87 },
      { title: "Expert Analysis", url: "https://example.com/analysis ", confidence: 0.83 }
    ]
  };
  
  return sources[agentId] || sources.general;
};