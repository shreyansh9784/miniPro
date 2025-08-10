from flask import Flask, request, jsonify
from langchain_ollama import OllamaLLM
from langchain_core.prompts import ChatPromptTemplate
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

class ChatHandler:
    def __init__(self):
        self.model = OllamaLLM(model="gemma3:1b")
        self.chat_history = {}
        
    def format_chat_history(self, history):
        return "\n".join([f"{msg['role']}: {msg['content']}" for msg in history])
        
    def get_response(self, video_id, transcript, summary, question):
        if video_id not in self.chat_history:
            self.chat_history[video_id] = []

        # Format prompt with full context and chat history
        prompt_template = """You are an AI assistant helping with a YouTube video.
Use the provided context to answer questions accurately.

Full Video Transcript:
{transcript}

Video Summary:
{summary}

Previous Conversation:
{chat_history}

Current Question: {question}

Provide a clear, focused answer based on the video content. If the information isn't in the video, say so."""

        prompt = ChatPromptTemplate.from_template(prompt_template)
        chain = prompt | self.model

        try:
            # Get response using the full context
            result = chain.invoke({
                "transcript": transcript,
                "summary": summary,
                "chat_history": self.format_chat_history(self.chat_history[video_id]),
                "question": question
            })

            # Update chat history
            self.chat_history[video_id].append({
                "role": "user",
                "content": question
            })
            self.chat_history[video_id].append({
                "role": "assistant",
                "content": result
            })

            # Keep only last 5 exchanges (10 messages)
            if len(self.chat_history[video_id]) > 10:
                self.chat_history[video_id] = self.chat_history[video_id][-10:]

            return result

        except Exception as e:
            print(f"Error getting chat response: {e}")
            return None

chat_handler = ChatHandler()

@app.route('/chat', methods=['POST'])
def chat():
    try:
        data = request.json
        video_id = data.get('videoId')
        transcript = data.get('transcript', '')
        summary = data.get('summary', '')
        question = data.get('message', '')

        if not all([video_id, transcript, question]):
            return jsonify({'error': 'Missing required fields'}), 400

        response = chat_handler.get_response(video_id, transcript, summary, question)
        
        if response:
            return jsonify({'response': response})
        else:
            return jsonify({'error': 'Failed to generate response'}), 500

    except Exception as e:
        print(f"Chat error: {e}")
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    app.run(port=5001, debug=True)
