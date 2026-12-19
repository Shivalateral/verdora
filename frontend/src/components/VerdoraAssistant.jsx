import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageCircle, X, Send, Sparkles, ShoppingBag, Trash2, Headphones } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useCart } from '@/context/CartContext';

const INITIAL_MESSAGES = [
  {
    id: 'welcome',
    sender: 'bot',
    text: "Hello! I'm your RealOne Grocery Assistant. Ask me to find fresh groceries, compare prices, check active offers, or track your latest order.",
    timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    suggested_questions: [
      'Show me fresh vegetables',
      'Do you have A2 milk?',
      'What offers are active right now?',
      'Where is my latest order?',
    ],
  },
];

export function VerdoraAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const { addToCart } = useCart();
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, typing, open]);

  const sendMessage = async (textToSend) => {
    const query = (textToSend ?? input).trim();
    if (!query || typing) return;
    if (!textToSend) setInput('');

    const userMsg = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setTyping(true);

    try {
      const res = await apiRequest('/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({ message: query }),
      });
      const botMsg = {
        id: `b-${Date.now()}`,
        sender: 'bot',
        text: res.reply,
        products: res.products || [],
        order_summary: res.order_summary || null,
        suggested_questions: res.suggested_questions || [],
        escalate_to_support: res.escalate_to_support || false,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'bot',
          text: 'Sorry, I had trouble reaching the RealOne Grocery catalogue service. Please try again.',
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setTyping(false);
    }
  };

  return (
    <>
      {/* Floating Launcher */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 left-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-forest-900 text-cream-50 shadow-2xl border border-sage-400/30 hover:bg-forest-800 transition"
        aria-label="Open RealOne Grocery Assistant"
      >
        <Sparkles className="w-4 h-4 text-citrus-400" />
        <span className="text-xs font-bold hidden sm:inline">Grocery Assistant</span>
        <MessageCircle className="w-4 h-4 sm:hidden" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            className="fixed bottom-20 left-4 right-4 sm:right-auto sm:w-96 z-50 bg-white rounded-3xl shadow-2xl border border-forest-900/15 overflow-hidden flex flex-col max-h-[75vh]"
          >
            {/* Header */}
            <div className="bg-forest-950 text-cream-50 px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-forest-800 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-citrus-400" />
                </div>
                <div>
                  <p className="text-xs font-bold tracking-wide">REALONE ASSISTANT</p>
                  <p className="text-[10px] text-sage-300">Live Catalogue & Order Helper</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setMessages(INITIAL_MESSAGES)}
                  className="p-1.5 rounded-full hover:bg-forest-800 text-sage-200"
                  title="Clear conversation"
                  aria-label="Clear conversation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-full hover:bg-forest-800 text-sage-200"
                  aria-label="Close assistant"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-cream-50/70">
              {messages.map((m) => (
                <div key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-forest-900 text-cream-50 rounded-br-sm'
                        : 'bg-white border border-forest-900/10 text-charcoal-900 rounded-bl-sm shadow-sm'
                    }`}
                  >
                    {m.text}
                  </div>
                  <span className="text-[10px] text-charcoal-700/60 mt-0.5 px-1">{m.timestamp}</span>

                  {/* Real Catalogue Product Cards */}
                  {m.products && m.products.length > 0 && (
                    <div className="mt-2 space-y-2 w-full">
                      {m.products.map((p) => (
                        <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-2xl bg-white border border-forest-900/10 shadow-sm">
                          <img src={p.primary_image || ''} alt={p.name} className="w-12 h-12 rounded-xl object-cover shrink-0" />
                          <div className="flex-1 min-w-0">
                            <Link to={`/products/${p.slug}`} className="text-xs font-bold text-forest-950 hover:underline block truncate">
                              {p.name}
                            </Link>
                            <p className="text-[11px] text-charcoal-700">
                              {formatINR(p.effective_price)} / {p.unit} • {p.in_stock ? 'In Stock' : 'Out of Stock'}
                            </p>
                          </div>
                          <button
                            disabled={!p.in_stock}
                            onClick={() => addToCart(p.id, 1)}
                            className="p-2 rounded-full bg-forest-900 text-cream-50 disabled:opacity-40"
                            aria-label={`Add ${p.name} to cart`}
                          >
                            <ShoppingBag className="w-3.5 h-3.5 text-citrus-400" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {m.order_summary && (
                    <Link
                      to={`/orders/${m.order_summary.id}`}
                      className="mt-1.5 inline-block px-3 py-1.5 rounded-full bg-forest-100 text-forest-900 text-[11px] font-bold hover:bg-forest-200"
                    >
                      View Order {m.order_summary.order_number} →
                    </Link>
                  )}

                  {m.escalate_to_support && (
                    <Link
                      to="/profile"
                      className="mt-1.5 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-citrus-400 text-forest-950 text-[11px] font-bold"
                    >
                      <Headphones className="w-3 h-3" /> Open Support Ticket
                    </Link>
                  )}

                  {m.suggested_questions && m.suggested_questions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {m.suggested_questions.map((sq) => (
                        <button
                          key={sq}
                          onClick={() => sendMessage(sq)}
                          className="px-2.5 py-1 rounded-full bg-white border border-forest-900/15 text-[11px] font-medium text-forest-900 hover:bg-forest-50"
                        >
                          {sq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {typing && (
                <div className="inline-flex items-center gap-1 px-3 py-2 rounded-2xl bg-white border border-forest-900/10 text-xs text-charcoal-700">
                  <span className="animate-pulse">Checking RealOne Grocery catalogue...</span>
                </div>
              )}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-3 bg-white border-t border-forest-900/10 flex gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about vegetables, milk, offers, orders..."
                className="flex-1 px-3.5 py-2 rounded-full bg-cream-50 border border-forest-900/15 text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={typing || !input.trim()}
                className="p-2.5 rounded-full bg-forest-900 text-cream-50 disabled:opacity-40"
                aria-label="Send message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
