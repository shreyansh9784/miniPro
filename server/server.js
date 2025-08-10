// server.js

const express = require('express');
const cors = require('cors');
const PDFDocument = require('pdfkit');
const { YoutubeTranscript } = require('youtube-transcript');
const path = require('path');
const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args)); // ✅ Fix fetch
const { spawn } = require('child_process');

const app = express();

app.use(cors());
app.use(express.json());

const PORT = 5000;

// Utility to extract YouTube video ID
function extractYouTubeID(url) {
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
}

// Check available Ollama models+
async function verifyOllamaModel() {
  try {
    const response = await fetch('http://localhost:11434/api/tags');
    const data = await response.json();
    const supportedModels = ['gemma3:1b', 'llama2'];
    return {
      available: data.models?.some(model => supportedModels.includes(model.name)),
      models: data.models?.filter(model => supportedModels.includes(model.name)) || []
    };
  } catch (error) {
    console.error('Error verifying Ollama model:', error.message);
    return { available: false, models: [] };
  }
}

// Store video data and chat history in memory
const videoStore = new Map();
const chatHistory = new Map();

// Route: Summarize a YouTube video
app.post('/summarize', async (req, res) => {
  const { videoUrl } = req.body;

  if (!videoUrl) {
    return res.status(400).json({ error: 'Video URL is required' });
  }

  try {
    const modelStatus = await verifyOllamaModel();
    if (!modelStatus.available) {
      console.error('❌ No supported models found');
      return res.status(503).json({
        error: "No supported models available. Please run:\n" +
               "'ollama pull gemma3:1b' or similar."
      });
    }
    const modelToUse = modelStatus.models[0].name;
    console.log(`📝 Using model: ${modelToUse}`);

    const videoId = extractYouTubeID(videoUrl);
    if (!videoId) {
      return res.status(400).json({ error: 'Invalid YouTube URL.' });
    }

    const transcript = await YoutubeTranscript.fetchTranscript(videoId, { lang: 'en' });
    const fullText = transcript.map(item => item.text).join(' ').replace(/\s+/g, ' ').trim();
    let summaryText = fullText;

    // Only truncate for summary generation, keep full for chat
    if (fullText.length > 1500) {
      summaryText = fullText.slice(0, 1500) + '...';
    }

    const ollamaResponse = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelToUse,
        prompt: `Summarize the YouTube video in 10 sentences:\n\n${summaryText}`,
        stream: false,
        options: { temperature: 0.3, top_k: 40, top_p: 0.9, num_predict: 500 }
      })
    });

    if (!ollamaResponse.ok) {
      throw new Error(`Ollama API error: ${ollamaResponse.status}`);
    }

    const ollamaData = await ollamaResponse.json();
    if (!ollamaData.response) {
      throw new Error('No response from Ollama.');
    }

    const paragraphs = ollamaData.response
      .split('\n\n')
      .map(p => p.trim())
      .filter(p => p.length > 0);

    const summary = {
      text: paragraphs.join('\n\n'),
      shortSummary: `${paragraphs[0]}\n\n${paragraphs[paragraphs.length - 1]}`
    };

    // Store full transcript for chat
    videoStore.set(videoId, {
      transcript: fullText, // Store complete transcript
      summary: summary.text
    });

    res.json(summary);

  } catch (error) {
    console.error('💥 Error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Chat endpoint
app.post('/chat', async (req, res) => {
  const { videoId, message } = req.body;

  if (!videoId || !message) {
    return res.status(400).json({ error: 'Video ID and message are required' });
  }

  try {
    const videoData = videoStore.get(videoId);
    if (!videoData) {
      return res.status(404).json({ 
        error: 'Video data not found. Please summarize first.' 
      });
    }

    const response = await fetch('http://localhost:5001/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoId,
        message,
        transcript: videoData.transcript,
        summary: videoData.summary
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Chat server error');
    }

    res.json(data);

  } catch (error) {
    console.error('Chat Error:', error);
    res.status(500).json({ error: 'Failed to process chat request' });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
