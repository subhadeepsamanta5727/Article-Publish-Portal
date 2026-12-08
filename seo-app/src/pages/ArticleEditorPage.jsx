/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
/**
 * ARTICLE EDITOR PAGE
 * 
 * Main workspace for users to create, edit, and publish articles
 * Supports multiple images and reference links with responsive layout
 * 
 * Workflow:
 * 1. User creates article (auto-generated articleId)
 * 2. User enters title, keywords, abstract in draft mode
 * 3. User uploads multiple images (auto-compressed to 1200px width, 0.75 quality)
 * 4. User adds reference link URL
 * 5. User generates AI content or writes manually
 * 6. User saves draft (status: "writing")
 * 7. User pays for submission via Razorpay
 * 8. After payment: status transitions to "payment_pending" → "writing"
 * 9. User submits article (status: "submitted")
 * 
 * Layout Features:
 * - Images and reference link fields: Side-by-side on desktop (md:grid-cols-2)
 * - Images and reference link fields: Stacked on mobile
 * - Image preview grid with delete buttons
 * - Responsive form inputs with Tailwind
 * 
 * Field Mapping (IMPORTANT - matches backend Article model):
 * - Form state: images (array of URLs), refLink (string)
 * - Backend model: images (array), refLink (string)
 * - Note: NOT imageUrl/resourceLink (old field names)
 */
import {
  Bold,
  Download,
  Edit3,
  FileText,
  Heading2,
  Info,
  Italic,
  LoaderCircle,
  List,
  ListOrdered,
  Redo2,
  Save,
  Send,
  Sparkles,
  Underline,
  Undo2,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import StatusBadge from "../components/ui/StatusBadge";
import { errorMessage } from "../lib/api";
import { downloadRemotePdf } from "../lib/pdfActions";
import { startRazorpayCheckout, usePaymentCallbackToast } from "../lib/razorpayCheckout";
import {
  getArticle,
  downloadArticlePdf,
  submitArticle,
  updateArticle,
  generateArticleContent,
  uploadArticleFile,
} from "../services/articleService";

const sanitizeArticleHtml = (html) => {
  if (!html) return "";

  const parsed = new DOMParser().parseFromString(html, "text/html");
  const allowedTags = new Set([
    "A", "B", "BLOCKQUOTE", "BR", "DIV", "EM", "H1", "H2", "H3", "H4",
    "I", "LI", "OL", "P", "STRONG", "U", "UL",
  ]);
  const blockedTags = new Set(["IFRAME", "OBJECT", "SCRIPT", "STYLE"]);

  for (const element of [...parsed.body.querySelectorAll("*")]) {
    if (blockedTags.has(element.tagName)) {
      element.remove();
      continue;
    }
    if (!allowedTags.has(element.tagName)) {
      element.replaceWith(...element.childNodes);
      continue;
    }

    for (const attribute of [...element.attributes]) {
      if (element.tagName === "A" && attribute.name === "href") {
        try {
          const link = new URL(attribute.value, window.location.origin);
          if (["http:", "https:", "mailto:"].includes(link.protocol)) {
            element.setAttribute("href", link.href);
            continue;
          }
        } catch {
          // Remove links with invalid URLs.
        }
      }
      element.removeAttribute(attribute.name);
    }
  }

  return parsed.body.innerHTML;
};

export default function ArticleEditorPage() {
  const { user } = useAuth();
  const { articleId } = useParams();
  const [article, setArticle] = useState(null);      // Full article data from backend
  const [form, setForm] = useState({
    articleTitle: "",                                  // Article title
    keywords: "",                                      // Comma-separated keywords
    content: "",                                       // Full article body text
    images: [],                                        // Array of image URLs (IMPORTANT: array, not singular)
    refLink: "",                                       // Reference/source link URL
    articlePdfUrl: "",                                 // Optional completed article PDF URL
  });
  const [aiPrompt, setAiPrompt] = useState({ topic: "", keywords: "" });
  const aiPromptArticleId = useRef(null);
  const contentEditorRef = useRef(null);
  const [busy, setBusy] = useState(false);            // Saving/payment in progress
  const [generating, setGenerating] = useState(false); // AI content generation in progress
  const [previewOpen, setPreviewOpen] = useState(false); // Preview modal open state

  /**
   * Fetch article data from backend and populate form
   * Called on component mount and after payment
   * 
   * Syncs backend article fields with frontend form state:
   * - articleTitle: Direct sync
   * - keywords: Convert array to comma-separated string
   * - content: Direct sync
   * - images: Array of URLs (CRITICAL: must be array, not single URL)
   * - refLink: Direct sync
   */
  const refresh = async () => {
    try {
      const r = await getArticle(articleId);
      setArticle(r.data);
      setForm({
        articleTitle: r.data.articleTitle || "",
        keywords: (r.data.keywords || []).join(", "),  // Join array to comma-separated
        content: r.data.content || "",
        images: r.data.images || [],                    // IMPORTANT: Array from backend
        refLink: r.data.refLink || "",                  // IMPORTANT: Not resourceLink
        articlePdfUrl: r.data.articlePdfUrl || "",
      });
      if (aiPromptArticleId.current !== articleId) {
        setAiPrompt({
          topic: r.data.articleTitle || "",
          keywords: (r.data.keywords || []).join(", "),
        });
        aiPromptArticleId.current = articleId;
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  /**
   * Compress image file to reduce file size
   * Uses Canvas API to resize and reduce quality
   * 
   * @param {File} file - Image file to compress
   * @param {number} maxWidth - Maximum width in pixels (default 1200)
   * @param {number} quality - JPEG quality 0-1 (default 0.75)
   * @returns {Promise<string>} Base64 data URL of compressed image
   * 
   * Process:
   * 1. Read file as Data URL
   * 2. Create Image and wait for load
   * 3. Calculate new dimensions maintaining aspect ratio
   * 4. Draw to canvas at new size
   * 5. Convert canvas to blob as JPEG
   * 6. Read blob back as Data URL
   */
  const compressImage = (file, maxWidth = 1200, quality = 0.75) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const image = new Image();
        image.onload = () => {
          const ratio = Math.min(1, maxWidth / image.width);
          const width = Math.round(image.width * ratio);
          const height = Math.round(image.height * ratio);
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas context unavailable"));
            return;
          }
          ctx.drawImage(image, 0, 0, width, height);
          if (canvas.toBlob) {
            canvas.toBlob(
              (blob) => {
                if (!blob) {
                  reject(new Error("Image compression failed"));
                  return;
                }
                const compressedReader = new FileReader();
                compressedReader.onerror = reject;
                compressedReader.onloadend = () => resolve(compressedReader.result);
                compressedReader.readAsDataURL(blob);
              },
              "image/jpeg",
              quality,
            );
          } else {
            try {
              resolve(canvas.toDataURL("image/jpeg", quality));
            } catch (error) {
              reject(error);
            }
          }
        };
        image.onerror = reject;
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

  // Initial load on component mount
  useEffect(() => {
    refresh();
  }, [articleId]);

  useEffect(() => {
    if (!contentEditorRef.current) return;
    const safeContent = sanitizeArticleHtml(form.content);
    if (contentEditorRef.current.innerHTML !== safeContent) {
      contentEditorRef.current.innerHTML = safeContent;
    }
  }, [form.content]);

  usePaymentCallbackToast(refresh);

  const formatContent = (command, value) => {
    if (!contentEditorRef.current || !canEdit) return;
    contentEditorRef.current.focus();
    document.execCommand(command, false, value);
    const content = sanitizeArticleHtml(contentEditorRef.current.innerHTML);
    if (contentEditorRef.current.innerHTML !== content) {
      contentEditorRef.current.innerHTML = content;
    }
    setForm((current) => ({ ...current, content }));
  };

  /**
   * Save article to backend
   * Updates all fields: title, keywords, content, images, refLink
   * Converts comma-separated keywords to array
   * 
   * Backend updates Article document and returns updated record
   */
  const save = async () => {
    const r = await updateArticle(articleId, {
      ...form,
      content: sanitizeArticleHtml(form.content),
      keywords: form.keywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean),  // Convert comma-separated to array, trim whitespace, filter empty
    });
    setArticle(r.data);
    toast.success(r.message);
  };

  /**
   * Initiate Razorpay payment process
   * 
   * Steps:
   * 1. Load Razorpay script
   * 2. Create payment order (backend calculates amount)
   * 3. Open Razorpay modal
   * 4. User completes payment
   * 5. On success: verify payment signature with backend
   * 6. Refresh article (status updated to payment_pending → writing)
   * 7. On failure: show error and retry
   */
  const pay = async () => {
    setBusy(true);
    try {
      await startRazorpayCheckout({
        articleIds: [articleId],
        description: `Publication fee for ${articleId}`,
        user,
        successPath: `/articles/${articleId}`,
        failurePath: `/articles/${articleId}`,
        onVerified: () => {
          toast.success("Payment successful!");
          refresh();  // Reload article with updated status
        },
      });
    } catch (e) {
      const msg = errorMessage(e) || "Payment initialization failed";
      toast.error(msg);
      console.error("Payment error:", e);
    } finally {
      setBusy(false);
    }
  };

  /**
   * Save draft with loading state
   * Used for "Save" button in form
   */
  const saveDraft = async () => {
    setBusy(true);
    try {
      await save();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Generate article content using AI (Gemini)
   * 
   * Validation:
   * - Title and keywords required
   * - Prevent multiple simultaneous requests
   * 
   * Process:
   * 1. Show "Generating..." toast
   * 2. Call backend AI generation endpoint
   * 3. Receive generated content
   * 4. Update form state with generated content
   * 5. Show success/error message
   */
  const generateContent = async () => {
    if (!aiPrompt.topic.trim()) {
      toast.error("Please enter an AI topic");
      return;
    }
    if (!aiPrompt.keywords.trim()) {
      toast.error("Please enter AI keywords");
      return;
    }

    // Prevent multiple requests
    if (generating) {
      toast.error("Please wait for content generation to complete");
      return;
    }

    setGenerating(true);
    let toastId;
    try {
      toastId = toast.loading("Generating article with AI (max 45 seconds)...");
      const response = await generateArticleContent(articleId, {
        title: aiPrompt.topic,
        keywords: aiPrompt.keywords,
        resourceLink: form.refLink || undefined,
      });

      if (response.data?.content) {
        setForm((current) => ({
          ...current,
          content: sanitizeArticleHtml(response.data.content),
        }));
        toast.dismiss(toastId);
        toast.success("Article generated successfully!");
      } else {
        toast.dismiss(toastId);
        toast.error("No content was generated. Please try again.");
      }
    } catch (error) {
      toast.dismiss(toastId);
      const errorMsg = errorMessage(error);
      if (errorMsg.includes("took too long")) {
        toast.error("Generation took too long. Try simpler keywords.");
      } else {
        toast.error(errorMsg || "Failed to generate article content");
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      const response = await downloadArticlePdf(articleId);
      const blob = response;
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${form.articleTitle || "article"}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success("PDF downloaded successfully!");
    } catch (error) {
      toast.error(error.message || "Failed to download PDF");
    }
  };

  const dataUrlToBlob = (dataUrl) => {
    const [header, encoded] = dataUrl.split(",");
    const mime = header.match(/data:(.*?);/)?.[1] || "image/jpeg";
    const bytes = atob(encoded);
    return new Blob([Uint8Array.from(bytes, (character) => character.charCodeAt(0))], { type: mime });
  };

  const uploadFile = async (file) => (await uploadArticleFile(articleId, file)).data;

  const downloadAttachedPdf = async () => {
    try {
      await downloadRemotePdf(article.articlePdfUrl, `${article.articleId}-attached.pdf`);
      toast.success("Attached PDF download started");
    } catch (error) {
      toast.error(error.message || "Unable to download attached PDF");
    }
  };


  const submit = async () => {
    setBusy(true);
    try {
      await save();
      const r = await submitArticle(articleId);
      toast.success(r.message);
      await refresh();
      setPreviewOpen(true);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (!article) return <p className="text-slate-500">Loading article…</p>;
  const canEdit =
    article.paymentStatus === "paid" &&
    !["submitted", "pending", "delivered"].includes(article.status);
  const articlePrice = (Number(article.packagePrice || 0) + Number(article.publisherPrice || 0)).toFixed(2);
  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            {article.articleId} · {article.category?.title}
          </p>
          <h1 className="mt-1 text-3xl font-bold">
            {article.articleTitle || "Your article workspace"}
          </h1>
        </div>
        <StatusBadge status={article.status} />
      </div>
        {article.status === "Failed" && (
          <section className="card mt-7 border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
            This article was marked Failed by the admin. You can edit it and submit it again for review.
          </section>
        )}
      {previewOpen && (
        <section className="card mt-7 border-slate-200 bg-slate-50 p-6 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold">Submission preview</h2>
              <p className="mt-1 text-sm text-slate-500">
                Your article has been submitted. Use these actions to download the PDF or return to edit mode.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn-secondary"
                onClick={handleDownloadPdf}
              >
                <Download size={17} />
                Download PDF
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setPreviewOpen(false)}
              >
                <Edit3 size={17} />
                Edit article
              </button>
            </div>
          </div>
          <div className="mt-6 space-y-6">
            <div>
              <p className="text-sm font-semibold text-slate-500">Title</p>
              <p className="mt-1 text-slate-700">{article.articleTitle || "Untitled article"}</p>
            </div>
            {article.images && article.images.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-slate-500">Images</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {article.images.map((img, idx) => (
                    <img
                      key={idx}
                      src={img}
                      alt={`Article image ${idx + 1}`}
                      className="h-32 w-full rounded-lg border object-cover"
                    />
                  ))}
                </div>
              </div>
            )}
            {article.refLink && (
              <div>
                <p className="text-sm font-semibold text-slate-500">Reference link</p>
                <a
                  href={article.refLink}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 underline"
                >
                  {article.refLink}
                </a>
              </div>
            )}
            {article.articlePdfUrl && (
              <div>
                <p className="text-sm font-semibold text-slate-500">Attached article PDF</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={downloadAttachedPdf}><Download size={15} /> Download PDF</button>
                </div>
              </div>
            )}
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-slate-500">Content preview</p>
                <div
                  className="mt-1 text-slate-700 whitespace-pre-line"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeArticleHtml(article.content) || "No content written yet.",
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      )}
      {article.paymentStatus !== "paid" ? (
        <section className="card mt-7 border-amber-200 bg-amber-50 p-6 dark:border-amber-900 dark:bg-amber-950/40">
          <div className="flex gap-4">
            <WalletCards className="mt-1 text-amber-700" />
            <div>
              <h2 className="font-bold">Complete the publication payment</h2>
              <p className="mt-1 text-sm text-amber-800">
                Pay ₹{articlePrice} to unlock the writing and submission workspace.
              </p>
              <button
                disabled={busy}
                onClick={pay}
                className="btn-primary mt-4"
              >
                Pay ₹{articlePrice}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <div className="mt-7 grid items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <section className="card overflow-hidden border-blue-100 p-0 dark:border-slate-800">
              <div className="flex items-center justify-between gap-3 border-b border-blue-100 bg-gradient-to-r from-blue-50 via-white to-teal-50 px-6 py-4 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
                <div className="flex items-center gap-3">
                  <span className="rounded-xl bg-blue-100 p-2.5 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    <FileText size={19} />
                  </span>
                  <div>
                    <h2 className="font-bold text-slate-900">Article details</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Title, keywords, and supporting files
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-blue-200 bg-white/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300">
                  Article
                </span>
              </div>
              <div className="p-6">
                <div className="grid gap-5">
                <label className="label">
                  Article title
                  <input
                    disabled={!canEdit}
                    className="field"
                    value={form.articleTitle}
                    onChange={(e) =>
                      setForm({ ...form, articleTitle: e.target.value })
                    }
                  />
                </label>
                <label className="label">
                  Keywords{" "}
                  <span className="font-normal text-slate-400">
                    (comma separated)
                  </span>
                  <input
                    disabled={!canEdit}
                    className="field"
                    value={form.keywords}
                    onChange={(e) =>
                      setForm({ ...form, keywords: e.target.value })
                    }
                  />
                </label>
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label htmlFor="article-images-input" className="label">
                    Article images
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      id="article-images-input"
                      disabled={!canEdit}
                      className="field"
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={async (e) => {
                        const input = e.currentTarget;
                        const files = input.files;
                        if (!files) return;
                        try {
                          const uploaded = [];
                          for (let i = 0; i < files.length; i++) {
                            const file = files[i];
                            const compressedImage = await compressImage(file, 1200, 0.75);
                            const result = await uploadFile(dataUrlToBlob(compressedImage));
                            uploaded.push(result.url);
                          }
                          setForm({ ...form, images: [...form.images, ...uploaded] });
                          await refresh();
                        } catch {
                          toast.error("Unable to read or compress the images.");
                        } finally {
                          input.value = "";
                        }
                      }}
                    />
                  </div>
                  {form.images.length > 0 && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {form.images.map((img, idx) => (
                        <div key={idx} className="relative">
                          <img
                            src={img}
                            alt={`Article preview ${idx + 1}`}
                            className="max-h-48 rounded-xl border object-contain"
                          />
                          <button
                            type="button"
                            disabled={!canEdit}
                            aria-label={`Remove image ${idx + 1}`}
                            title={`Remove image ${idx + 1}`}
                            className="btn-secondary absolute -right-2 -top-2 p-1 text-xs"
                            onClick={() => setForm((current) => ({
                              ...current,
                              images: current.images.filter((_, i) => i !== idx),
                            }))}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="article-pdf-input" className="label">
                    Completed article PDF
                  </label>
                  <input
                    id="article-pdf-input"
                    disabled={!canEdit}
                    className="field"
                    type="file"
                    accept="application/pdf"
                    onChange={async (e) => {
                      const file = e.currentTarget.files?.[0];
                      if (!file) return;
                      try {
                        const result = await uploadFile(file);
                        setForm({ ...form, articlePdfUrl: result.url });
                        toast.success("Article PDF uploaded");
                      } catch (error) {
                        toast.error(errorMessage(error));
                      } finally {
                        e.currentTarget.value = "";
                      }
                    }}
                  />
                  {form.articlePdfUrl && (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <a className="text-sm text-blue-700 underline dark:text-blue-300" href={form.articlePdfUrl} target="_blank" rel="noreferrer">
                        View uploaded PDF
                      </a>
                      <button
                        type="button"
                        disabled={!canEdit}
                        className="btn-secondary px-3 py-1.5 text-xs"
                        onClick={() => setForm((current) => ({ ...current, articlePdfUrl: "" }))}
                      >
                        <X size={14} />
                        Remove PDF
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="article-reference-link" className="label">
                    Reference link
                  </label>
                  <div className="flex items-start gap-2">
                    <input
                      id="article-reference-link"
                      disabled={!canEdit}
                      className="field flex-1"
                      type="url"
                      placeholder="https://example.com/resource"
                      value={form.refLink}
                      onChange={(e) =>
                        setForm({ ...form, refLink: e.target.value })
                      }
                    />
                    {form.refLink && (
                      <button
                        type="button"
                        disabled={!canEdit}
                        className="btn-secondary mt-1.5 px-3 py-2 text-xs"
                        onClick={() => setForm((current) => ({ ...current, refLink: "" }))}
                      >
                        <X size={14} />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
              </div>
              </div>
            </section>
            <aside className="card overflow-hidden border-teal-200/70 p-0 shadow-[0_12px_36px_rgba(13,148,136,0.10)] lg:sticky lg:top-6">
              <div className="relative overflow-hidden bg-gradient-to-br from-teal-700 via-teal-600 to-blue-700 px-5 py-5 text-white">
                <div
                  aria-hidden="true"
                  className="absolute -right-8 -top-10 h-32 w-32 rounded-full border-[18px] border-white/10"
                />
                <div className="relative">
                  <div className="flex items-start gap-3">
                    <span className="rounded-2xl bg-white/15 p-3 ring-1 ring-white/25">
                      <Sparkles size={21} />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-teal-100">
                        AI writing assistant
                      </p>
                      <h2 className="mt-1 text-lg font-bold">Create your first draft</h2>
                      <p className="mt-1 text-sm leading-5 text-white/80">
                        Turn a topic and keywords into a structured article.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-4 p-5">
                <label className="label block">
                  <span className="font-semibold">Topic / article title</span>
                  <input
                    disabled={!canEdit}
                    className="field"
                    placeholder="e.g. How small businesses can use SEO"
                    value={aiPrompt.topic}
                    onChange={(e) =>
                      setAiPrompt({ ...aiPrompt, topic: e.target.value })
                    }
                  />
                  <span className="mt-1.5 block text-xs font-normal text-slate-500">
                    Be specific to guide the article’s direction.
                  </span>
                </label>
                <label className="label block">
                  <span className="font-semibold">Keywords</span>
                  <input
                    disabled={!canEdit}
                    className="field"
                    placeholder="e.g. SEO, content marketing"
                    value={aiPrompt.keywords}
                    onChange={(e) =>
                      setAiPrompt({ ...aiPrompt, keywords: e.target.value })
                    }
                  />
                  <span className="mt-1.5 block text-xs font-normal text-slate-500">
                    Separate keywords with commas.
                  </span>
                </label>
                <button
                  type="button"
                  disabled={generating || !aiPrompt.topic.trim() || !aiPrompt.keywords.trim() || !canEdit}
                  onClick={generateContent}
                  className="btn-primary h-12 w-full bg-gradient-to-r from-teal-700 to-blue-700 shadow-lg shadow-teal-700/15 hover:from-teal-800 hover:to-blue-800"
                  title={generating ? "Generating article content..." : "Generate article with AI (max 45 seconds)"}
                >
                  {generating ? (
                    <LoaderCircle className="animate-spin" size={17} />
                  ) : (
                    <Sparkles size={17} />
                  )}
                  {generating ? "Writing your draft..." : "Generate with AI"}
                </button>
                <div className="flex gap-2 rounded-xl border border-teal-100 bg-teal-50/80 p-3 text-xs leading-5 text-teal-900 dark:border-teal-900 dark:bg-teal-950/50 dark:text-teal-100">
                  <Info className="mt-0.5 shrink-0 text-teal-700 dark:text-teal-300" size={15} />
                  <p>
                    Prompt details only guide AI. Generated content replaces the current article text, not its title or keywords.
                  </p>
                </div>
              </div>
            </aside>
          </div>
          <section className="card mt-6 overflow-hidden border-teal-100 p-0 dark:border-slate-800">
            <header className="flex items-center justify-between gap-3 border-b border-teal-100 bg-gradient-to-r from-teal-50 via-white to-blue-50 px-6 py-4 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-teal-100 p-2.5 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                  <FileText size={19} />
                </span>
                <div>
                  <h2 className="font-bold text-slate-900">Article content</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Write and format your article draft
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-teal-200 bg-white/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-teal-300">
                Editor
              </span>
            </header>
            <div className="p-6">
              <div
                role="toolbar"
                aria-label="Article formatting tools"
                className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
              >
                {[
                  { label: "Bold", command: "bold", Icon: Bold },
                  { label: "Italic", command: "italic", Icon: Italic },
                  { label: "Underline", command: "underline", Icon: Underline },
                  { label: "Heading", command: "formatBlock", value: "<h2>", Icon: Heading2 },
                  { label: "Bulleted list", command: "insertUnorderedList", Icon: List },
                  { label: "Numbered list", command: "insertOrderedList", Icon: ListOrdered },
                  { label: "Undo", command: "undo", Icon: Undo2 },
                  { label: "Redo", command: "redo", Icon: Redo2 },
                ].map(({ label, command, value, Icon }) => (
                  <button
                    key={label}
                    type="button"
                    disabled={!canEdit}
                    aria-label={label}
                    title={label}
                    className="btn-secondary h-9 w-9 p-0"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => formatContent(command, value)}
                  >
                    <Icon size={16} />
                  </button>
                ))}
              </div>
              <div
                ref={contentEditorRef}
                contentEditable={canEdit}
                suppressContentEditableWarning
                role="textbox"
                aria-label="Article content"
                aria-multiline="true"
                className="field mt-4 min-h-[320px] whitespace-pre-wrap leading-7"
                onInput={(event) => {
                  const content = sanitizeArticleHtml(event.currentTarget.innerHTML);
                  setForm((current) => ({
                    ...current,
                    content,
                  }));
                }}
                onPaste={(event) => {
                  event.preventDefault();
                  document.execCommand(
                    "insertText",
                    false,
                    event.clipboardData.getData("text/plain"),
                  );
                }}
              />
            </div>
          </section>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            {previewOpen && (
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="btn-secondary"
              >
                Close preview
              </button>
            )}
            {["submitted", "pending", "delivered"].includes(
              article.status,
            ) && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleDownloadPdf}
              >
                <Download size={17} />
                Download PDF
              </button>
            )}
            {canEdit && (
              <>
                <button
                  disabled={busy}
                  onClick={saveDraft}
                  className="btn-secondary"
                >
                  <Save size={17} />
                  Save draft
                </button>
                <button
                  disabled={busy}
                  onClick={submit}
                  className="btn-primary"
                >
                  <Send size={17} />
                  Submit article
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
