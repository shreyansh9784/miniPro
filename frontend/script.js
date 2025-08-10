const summarizeBtn = document.getElementById('summarize-btn');
const videoUrlInput = document.getElementById('video-url');
const loader = document.getElementById('loader');
const summarySection = document.getElementById('summary-section');
const videoThumbnail = document.getElementById('video-thumbnail');
const videoTitle = document.getElementById('video-title');
const summaryText = document.getElementById('summary-text');
const copyBtn = document.getElementById('copy-btn');
const downloadBtn = document.getElementById('download-btn');

// Theme Toggle
const themeToggle = document.getElementById('theme-toggle');
const prefersDarkScheme = window.matchMedia('(prefers-color-scheme: dark)');

function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    themeToggle.textContent = theme === 'dark' ? '☀️' : '🌓';
}

// Check for saved theme or system preference
const savedTheme = localStorage.getItem('theme');
if (savedTheme) {
    setTheme(savedTheme);
} else if (prefersDarkScheme.matches) {
    setTheme('dark');
}

themeToggle.addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    setTheme(currentTheme === 'dark' ? 'light' : 'dark');
});

let currentVideoId = null;

function addMessage(text, type) {
  const chatMessages = document.getElementById('chat-messages');
  if (!chatMessages) return;
  
  const messageDiv = document.createElement('div');
  messageDiv.className = `chat-message ${type}-message`;
  messageDiv.textContent = text;
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function initializeChatFunctionality() {
  const chatMessages = document.getElementById('chat-messages');
  const chatInput = document.getElementById('chat-input');
  const chatSubmit = document.getElementById('chat-submit');

  if (!chatMessages || !chatInput || !chatSubmit) return;

  chatSubmit.addEventListener('click', async () => {
    const message = chatInput.value.trim();
    if (!message || !currentVideoId) return;

    try {
      addMessage(message, 'user');
      chatInput.value = '';

      const response = await fetch('http://localhost:5000/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: currentVideoId, message })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      addMessage(data.response, 'bot');

    } catch (error) {
      console.error('Chat error:', error);
      addMessage('Sorry, I encountered an error. Please try again.', 'bot');
    }
  });

  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      chatSubmit.click();
    }
  });
}

function clearChat() {
  const chatMessages = document.getElementById('chat-messages');
  if (chatMessages) {
    chatMessages.innerHTML = '';
  }
}

// Update summarize button event listener
summarizeBtn.addEventListener('click', async () => {
  const videoUrl = videoUrlInput.value.trim();
  
  if (!videoUrl) {
    alert('Please paste a video URL!');
    return;
  }

  try {
    const newVideoId = extractYouTubeID(videoUrl);
    if (!newVideoId) {
      alert('Invalid YouTube URL!');
      return;
    }

    // Clear chat if video ID changes
    if (currentVideoId !== newVideoId) {
      clearChat();
    }
    currentVideoId = newVideoId;

    // Show loader, hide summary
    loader.classList.remove('hidden');
    summarySection.classList.add('hidden');

    const response = await fetch('http://localhost:5000/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoUrl })
    });
    
    const data = await response.json();

    if (response.ok) {
      loader.classList.add('hidden');
      summarySection.classList.remove('hidden');

      videoThumbnail.src = `https://img.youtube.com/vi/${currentVideoId}/0.jpg`;
      videoTitle.textContent = "Video Summary";

      // Display the short summary with paragraphs
      const summaryHtml = data.shortSummary.split('\n\n')
        .map(paragraph => `<p class="summary-paragraph">${paragraph}</p>`)
        .join('');

      summaryText.innerHTML = summaryHtml;

      // Make chat section visible and initialize it
      const chatSection = document.querySelector('.chat-section');
      if (chatSection) {
        chatSection.style.display = 'block';
        initializeChatFunctionality();
      }
    } else {
      alert(data.error || "Something went wrong!");
      loader.classList.add('hidden');
    }
  } catch (error) {
    console.error(error);
    loader.classList.add('hidden');
    alert("Server error! Please try again.");
  }
});

// Copy button functionality
copyBtn.addEventListener('click', () => {
  const summary = Array.from(summaryText.getElementsByClassName('summary-paragraph'))
    .map(p => p.textContent)
    .join('\n\n');

  navigator.clipboard.writeText(summary)
    .then(() => alert('Summary copied to clipboard!'))
    .catch(() => alert('Failed to copy summary'));
});

// Download PDF functionality
downloadBtn.addEventListener('click', async () => {
  const text = Array.from(summaryText.getElementsByClassName('summary-paragraph'))
    .map(p => p.textContent)
    .join('\n\n');
  const title = videoTitle.textContent;
  
  try {
    const response = await fetch('http://localhost:5000/generate-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, title })
    });

    if (!response.ok) throw new Error('PDF generation failed');

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_summary.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error(error);
    alert('Failed to download PDF. Please try again.');
  }
});

// Helper Function to Extract YouTube ID
function extractYouTubeID(url) {
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length == 11) ? match[2] : null;
}

// Helper function to validate YouTube URL
function isValidYouTubeUrl(url) {
  const youtubeRegex = /^(https?:\/\/)?(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[a-zA-Z0-9_-]{11}$/;
  return youtubeRegex.test(url);
}
