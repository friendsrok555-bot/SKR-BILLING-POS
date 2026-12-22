import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  ImagePlus,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { isPostedFinancialSale, usePosStore } from '../contexts/PosStoreContext';
import { useColorTheme } from '../contexts/ThemeContext';
import { getStaffRoleLabel } from '../utils/staffRoles';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imagePreview?: string;
}

export function AiAssistantView() {
  const { dbState, activeStaff, isOnline, activeCompany } = usePosStore();
  const { theme } = useColorTheme();
  const { shop, items, invoices, purchases, parties, accountingEntries } = dbState;
  const perms = activeStaff.permissions;

  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: `Namaste! I am your Gemini AI Assistant for ${shop.name} (${activeCompany.financialYear}). Ask me about daily sales, low-stock & expiry alerts, Udhar follow-ups, GST summaries, or attach a bill/stock photo to analyze.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
    name: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const quickPrompts = useMemo(() => {
    const prompts: string[] = [];
    if (lang === 'hi') {
      prompts.push('कौन से आइटम कम स्टॉक में हैं या अगले 30 दिनों में एक्सपायर होने वाले हैं?');
      if (perms.manageParties !== false) {
        prompts.push('किन ग्राहकों का उधार बाकी है और WhatsApp रिमाइंडर ड्राफ्ट बनाओ');
      }
      if (perms.viewProfitReports) {
        prompts.push('आज और इस महीने की बिक्री, मुनाफ़ा और शुद्ध GST देयता बताओ');
      } else {
        prompts.push('आज की कुल बिक्री और बिल समरी दिखाओ');
      }
    } else {
      prompts.push('Which items are low stock or expiring within 30 days, and what should I reorder?');
      if (perms.manageParties !== false) {
        prompts.push('Who are the top Udhar customers due and draft polite WhatsApp payment reminders.');
      }
      if (perms.viewProfitReports) {
        prompts.push('Summarize today & monthly sales, estimated profit, and net GST payable.');
      } else {
        prompts.push('Summarize today’s counter sales and top selling items.');
      }
    }
    return prompts;
  }, [lang, perms.manageParties, perms.viewProfitReports]);

  const storeContext = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const monthPrefix = today.slice(0, 7);
    const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

    const postedSales = invoices.filter(isPostedFinancialSale);
    const todaySales = postedSales.filter((inv) => inv.invoiceDate === today);
    const monthSales = postedSales.filter((inv) => inv.invoiceDate.startsWith(monthPrefix));

    const lowStock = items
      .filter((it) => it.stockQty <= it.lowStockThreshold)
      .slice(0, 30)
      .map((it) => ({
        name: it.name,
        stockQty: it.stockQty,
        minStock: it.lowStockThreshold,
        unit: it.unit,
        retailPrice: it.retailPrice,
        ...(perms.viewPurchaseCost ? { unitCost: it.unitCost } : {}),
      }));

    const expiringSoon = items
      .filter((it) => it.expiryDate && it.expiryDate <= in30Days && it.stockQty > 0)
      .slice(0, 25)
      .map((it) => ({
        name: it.name,
        batchNo: it.batchNo,
        expiryDate: it.expiryDate,
        stockQty: it.stockQty,
        unit: it.unit,
      }));

    const ctx: Record<string, unknown> = {
      date: today,
      shop: {
        name: shop.name,
        financialYear: activeCompany.financialYear,
        gstin: shop.gstin,
        state: `${shop.stateName} (${shop.stateCode})`,
        upiId: shop.upiId,
      },
      staffUser: {
        name: activeStaff.name,
        role: getStaffRoleLabel(activeStaff.role),
      },
      sales: {
        todayBillCount: todaySales.length,
        todayRevenue: todaySales.reduce((s, i) => s + i.grandTotal, 0),
        monthBillCount: monthSales.length,
        monthRevenue: monthSales.reduce((s, i) => s + i.grandTotal, 0),
        totalInvoicesCount: postedSales.length,
        outputGstTotal: postedSales.reduce((s, i) => s + i.taxTotal, 0),
        recentInvoices: postedSales.slice(0, 15).map((i) => ({
          no: i.invoiceNumber,
          date: i.invoiceDate,
          party: i.partyName,
          total: i.grandTotal,
          udharDue: i.splitPayment.udhar,
          ...(perms.viewProfitReports ? { profit: i.totalProfit } : {}),
        })),
      },
      inventory: {
        totalSkuCount: items.length,
        lowStockCount: lowStock.length,
        lowStockItems: lowStock,
        expiringSoonWithin30Days: expiringSoon,
        sampleCatalog: items.slice(0, 25).map((it) => ({
          name: it.name,
          stockQty: it.stockQty,
          unit: it.unit,
          mrp: it.mrp,
          retailPrice: it.retailPrice,
          gstRate: it.gstRate,
          hsnCode: it.hsnCode,
        })),
      },
    };

    if (perms.manageParties !== false) {
      const receivables = parties
        .filter((p) => p.kind === 'customer' && p.currentBalance > 0)
        .sort((a, b) => b.currentBalance - a.currentBalance)
        .slice(0, 20)
        .map((p) => ({
          name: p.name,
          phone: p.phone,
          dueAmount: p.currentBalance,
          creditLimit: p.creditLimit,
        }));
      const payables = parties
        .filter((p) => p.kind === 'supplier' && p.currentBalance < 0)
        .slice(0, 15)
        .map((p) => ({
          name: p.name,
          phone: p.phone,
          payableAmount: Math.abs(p.currentBalance),
        }));
      ctx.parties = {
        totalUdharReceivable: receivables.reduce((s, p) => s + p.dueAmount, 0),
        topDebtors: receivables,
        supplierPayables: payables,
      };
    }

    if (perms.viewPurchaseCost) {
      const postedPurchases = (purchases || []).filter(
        (p) => !p.docType || p.docType === 'purchase_bill',
      );
      ctx.purchases = {
        purchaseBillCount: postedPurchases.length,
        totalPurchasesValue: postedPurchases.reduce((s, p) => s + p.grandTotal, 0),
        stockCostValuation: items.reduce((s, it) => s + Math.max(0, it.stockQty) * it.unitCost, 0),
      };
    }

    if (perms.viewProfitReports) {
      ctx.profit = {
        todayProfit: todaySales.reduce((s, i) => s + i.totalProfit, 0),
        monthProfit: monthSales.reduce((s, i) => s + i.totalProfit, 0),
        totalProfit: postedSales.reduce((s, i) => s + i.totalProfit, 0),
      };
    }

    if (perms.manageAccounting) {
      const expenses = (accountingEntries || []).filter((e) => e.entryType === 'expense');
      ctx.accounting = {
        totalExpenses: expenses.reduce((s, e) => s + e.amount, 0),
        expenseItcTotal: expenses
          .filter((e) => e.isGstEligible)
          .reduce((s, e) => s + e.gstAmount, 0),
      };
    }

    return ctx;
  }, [
    invoices,
    items,
    parties,
    purchases,
    accountingEntries,
    shop,
    activeCompany.financialYear,
    activeStaff.name,
    activeStaff.role,
    perms,
  ]);

  function handleAttachFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: 'Please choose an image file (JPG, PNG, WebP) such as a supplier bill or shelf photo.',
        },
      ]);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) return;
      setAttachedImage({
        base64: result.slice(commaIdx + 1),
        mimeType: file.type || 'image/jpeg',
        previewUrl: result,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function sendPrompt(promptText: string) {
    const text = promptText.trim();
    if ((!text && !attachedImage) || loading) return;

    const currentImage = attachedImage;
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: text || `Analyze attached image (${currentImage?.name || 'image'})`,
      imagePreview: currentImage?.previewUrl,
    };

    const historyPayload = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAttachedImage(null);
    setLoading(true);
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: text,
          history: historyPayload,
          storeContext,
          imageBase64: currentImage?.base64,
          mimeType: currentImage?.mimeType,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini assistant request failed.');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: data.reply || 'No response generated.',
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Unable to reach Gemini AI Assistant.',
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    }
  }

  async function handleCopyReply(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard denial
    }
  }

  function handleResetChat() {
    setMessages([
      {
        id: 'welcome_reset',
        role: 'assistant',
        text:
          lang === 'hi'
            ? `चैट रीसेट हो गई है। ${shop.name} के स्टॉक, बिक्री, उधार या GST के बारे में कुछ भी पूछें।`
            : `Started a fresh conversation for ${shop.name}. Ask anything about sales, stock, Udhar, or GST.`,
      },
    ]);
    setAttachedImage(null);
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            style={{ backgroundColor: theme.primary, color: theme.primaryText }}
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          >
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Gemini AI Store Assistant</h2>
            <p className="text-xs text-slate-500">
              Grounded in live {shop.name} data ({items.length} items, {invoices.length} bills) ·
              Role: {getStaffRoleLabel(activeStaff.role)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 rounded-md ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`px-2.5 py-1 rounded-md ${
                lang === 'hi' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              हिन्दी
            </button>
          </div>
          <button
            type="button"
            onClick={handleResetChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 text-xs flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Device is offline. Connect to the internet to query Gemini AI Assistant.</span>
        </div>
      )}

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((qp) => (
          <button
            key={qp}
            type="button"
            disabled={loading || !isOnline}
            onClick={() => sendPrompt(qp)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 text-left"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
            <span>{qp}</span>
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[520px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                style={
                  m.role === 'user'
                    ? { backgroundColor: theme.primary, color: theme.primaryText }
                    : undefined
                }
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                  m.role === 'user'
                    ? ''
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {m.imagePreview && (
                  <img
                    src={m.imagePreview}
                    alt="Attached store document"
                    className="max-h-48 rounded-lg border border-white/20 object-contain"
                  />
                )}
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.role === 'assistant' && m.id !== 'welcome' && m.id !== 'welcome_reset' && (
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleCopyReply(m.id, m.text)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId === m.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: theme.accent }} />
                <span>Gemini is analyzing your store data...</span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Pending Image Preview */}
        {attachedImage && (
          <div className="px-3 pt-2 pb-1 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={attachedImage.previewUrl}
                alt="Attachment preview"
                className="w-9 h-9 rounded object-cover border border-slate-300 shrink-0"
              />
              <span className="truncate font-medium text-slate-700">{attachedImage.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setAttachedImage(null)}
              className="p-1 text-slate-500 hover:text-slate-900 rounded"
              aria-label="Remove attached image"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="p-3 border-t border-slate-200 flex items-center gap-2 bg-white"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAttachFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            title="Attach bill, shelf, or handwritten list photo"
            className="p-2.5 text-slate-600 hover:text-slate-900 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg shrink-0 disabled:opacity-50"
            aria-label="Attach image"
          >
            <ImagePlus className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'बिक्री, स्टॉक, उधार, या GST के बारे में पूछें...'
                : 'Ask Gemini about stock, Udhar reminders, GST, or margins...'
            }
            className="flex-1 h-10 px-3.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
          <button
            type="submit"
            disabled={loading || !isOnline || (!input.trim() && !attachedImage)}
            style={{ backgroundColor: theme.accent, color: theme.accentText }}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-semibold rounded-lg hover:opacity-90 disabled:opacity-40 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>Ask Gemini</span>
          </button>
        </form>
      </div>
    </div>
  );
}
