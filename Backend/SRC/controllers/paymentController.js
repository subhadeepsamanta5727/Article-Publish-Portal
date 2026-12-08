const crypto = require("crypto");
const razorpay = require("../config/razorpay");
const Article = require("../Models/Article");
const Payment = require("../Models/Payment");
const mongoose = require("mongoose");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");

const formatRazorpayError = (error) =>
  error?.error?.description ||
  error?.error?.reason ||
  error?.message ||
  "Failed to create payment order";

const getPagination = (query) => {
  const requestedPage = Number.parseInt(query.page, 10);
  const requestedLimit = Number.parseInt(query.limit, 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 100)
    : 20;

  return { page, limit, skip: (page - 1) * limit };
};

const createPaymentOrder = asyncHandler(async (req, res) => {
  // articleId remains supported for an existing single-article client.
  const requestedIds = Array.isArray(req.body.articleIds)
    ? req.body.articleIds
    : req.body.articleId ? [req.body.articleId] : [];
  const articleIds = [...new Set(requestedIds.map((id) => String(id).trim()).filter(Boolean))];

  if (!articleIds.length) throw new ApiError(400, "At least one article ID is required");

  const articles = await Article.find({ articleId: { $in: articleIds }, userId: req.user.userId })
    .populate("packageId", "packageName currency")
    .populate("publisherId", "publisherName currency")
    .populate("publisherItems.publisherId", "publisherName currency");

  if (articles.length !== articleIds.length) throw new ApiError(404, "One or more articles were not found");
  
  // Validate no articles are already paid
  if (articles.some((article) => article.paymentStatus === "paid")) {
    throw new ApiError(400, "Payment is already completed for one or more articles");
  }
  
  // Validate all articles have required price field
  const articlesWithoutPrice = articles.filter((a) =>
    a.packagePrice < 0 || a.publisherPrice < 0 || (a.packagePrice === 0 && a.publisherPrice === 0)
  );
  if (articlesWithoutPrice.length > 0) {
    throw new ApiError(400, "One or more articles have invalid pricing information");
  }
  
  // Validate currency consistency
  const currencies = [...new Set(articles.map((a) => a.currency))];
  if (currencies.length > 1) {
    throw new ApiError(400, "All articles must have the same currency");
  }
  
  if (articles.some((article) => article.currency !== "INR")) {
    throw new ApiError(400, "Only INR packages are currently supported for Razorpay checkout");
  }

  // Prices are captured when an article is created, in rupees. Razorpay accepts paise.
  const totalInRupees = articles.reduce((total, article) => total + article.packagePrice + article.publisherPrice, 0);
  const amount = Math.round(totalInRupees * 100);
  
  if (!Number.isSafeInteger(amount) || amount < 100) {
    throw new ApiError(400, `Invalid payment amount calculated: ₹${totalInRupees}. Minimum is ₹1.`);
  }

  const summaries = new Map();
  articles.forEach((article) => {
    if (article.packageId) {
      const packageKey = String(article.packageId._id);
      const current = summaries.get(packageKey);
      if (current) current.quantity += 1;
      else summaries.set(packageKey, { packageId: article.packageId._id, packageName: article.packageId.packageName, unitPrice: article.packagePrice, quantity: 1 });
    }
  });
  const publisherSummaries = new Map();
  articles.forEach((article) => {
    const articlePublishers = article.publisherItems?.length
      ? article.publisherItems
      : article.publisherId
        ? [{ publisherId: article.publisherId, price: article.publisherPrice }]
        : [];
    articlePublishers.forEach((item) => {
      const publisher = item.publisherId;
      if (!publisher?._id) return;
      const key = String(publisher._id);
      const current = publisherSummaries.get(key);
      if (current) current.quantity += 1;
      else publisherSummaries.set(key, {
        publisherId: publisher._id,
        publisherName: publisher.publisherName,
        unitPrice: item.price,
        quantity: 1,
      });
    });
  });
  const packageSummary = [...summaries.values()];

  try {
    const noteArticleIds = articleIds.join(",");
    const order = await razorpay.orders.create({
      amount,
      currency: "INR",
      receipt: `ink-${Date.now()}`,
      notes: {
        articleIds: noteArticleIds.length > 250 ? `${noteArticleIds.slice(0, 247)}...` : noteArticleIds,
        articleCount: String(articleIds.length),
        userId: req.user.userId.toString(),
      },
    });

    const payment = await Payment.create({
      userId: req.user.userId,
      articleIds: articles.map((article) => article._id),
      packageSummary,
      publisherSummary: [...publisherSummaries.values()],
      razorpayOrderId: order.id,
      amount: order.amount,
      currency: order.currency,
      status: "created",
    });

    await Article.updateMany(
      { _id: { $in: articles.map((article) => article._id) } },
      { $set: { paymentId: payment._id, status: "payment_pending" } }
    );

    res.status(201).json(new ApiResponse(201, {
      orderId: order.id,
      amount: order.amount,
      totalInRupees,
      currency: order.currency,
      articleIds,
      totalArticles: articles.length,
      packages: packageSummary,
      publishers: [...publisherSummaries.values()],
      keyId: process.env.RAZORPAY_KEY_ID,
    }, "Payment order created successfully"));
  } catch (razorpayError) {
    const gatewayMessage = formatRazorpayError(razorpayError);
    const statusCode =
      Number.isInteger(razorpayError?.statusCode) && razorpayError.statusCode >= 400 && razorpayError.statusCode < 500
        ? razorpayError.statusCode
        : 500;
    console.error("Razorpay order creation failed:", {
      statusCode: razorpayError?.statusCode,
      code: razorpayError?.error?.code,
      description: gatewayMessage,
    });
    throw new ApiError(statusCode, `Payment gateway error: ${gatewayMessage}`);
  }
});

const normalizeOrigin = (value) =>
  typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";

const getSafeClientOrigin = (candidate) => {
  const configuredOrigin = normalizeOrigin(process.env.CLIENT_URL);
  const normalizedCandidate = normalizeOrigin(candidate);
  const allowedOrigins = [
    configuredOrigin,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ].filter(Boolean);
  return allowedOrigins.includes(normalizedCandidate)
    ? normalizedCandidate
    : (configuredOrigin || "http://localhost:5173");
};

const getSafeRelativePath = (candidate, fallback) => {
  if (typeof candidate !== "string") return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return fallback;
  return candidate;
};

const verifyAndCompletePayment = async ({
  payment,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) => {
  const generatedSignature = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  const signaturesMatch =
    typeof razorpaySignature === "string" &&
    generatedSignature.length === razorpaySignature.length &&
    crypto.timingSafeEqual(Buffer.from(generatedSignature), Buffer.from(razorpaySignature));

  if (!signaturesMatch) {
    if (payment.status !== "paid") {
      payment.status = "failed";
      await payment.save();
    }
    console.error("Payment signature verification failed for order:", razorpayOrderId);
    throw new ApiError(400, "Payment verification failed. The payment may have been tampered with.");
  }

  payment.razorpayPaymentId = razorpayPaymentId;
  payment.razorpaySignature = razorpaySignature;
  payment.status = "paid";
  payment.paidAt = payment.paidAt || new Date();
  await payment.save();

  const result = await Article.updateMany(
    { _id: { $in: payment.articleIds } },
    { $set: { paymentStatus: "paid", status: "writing", paymentId: payment._id } }
  );

  if (!result.matchedCount) {
    throw new ApiError(404, "Articles linked to this payment were not found. Please contact support.");
  }

  const articles = await Article.find({ _id: { $in: payment.articleIds } }).select("articleId");
  return {
    articleIds: articles.map((article) => article.articleId),
    paymentId: payment._id,
    razorpayPaymentId,
    status: "paid",
  };
};

const verifyPayment = asyncHandler(async (req, res) => {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw new ApiError(400, "Payment verification data is incomplete");
  }

  const payment = await Payment.findOne({ razorpayOrderId, userId: req.user.userId });
  if (!payment) {
    throw new ApiError(404, "Payment record not found. Please try creating a new payment order.");
  }

  try {
    const verification = await verifyAndCompletePayment({
      payment,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });
    res.status(200).json(new ApiResponse(200, verification, "Payment verified successfully"));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("Payment verification error:", error);
    throw new ApiError(500, "Payment verification failed. Please contact support if the problem persists.");
  }
});

const buildClientRedirectUrl = ({ clientOrigin, targetPath, status, errorMessage }) => {
  const url = new URL("/", clientOrigin);
  url.searchParams.set("redirect", targetPath);
  url.searchParams.set("payment_status", status);
  if (errorMessage) {
    url.searchParams.set("payment_error", errorMessage);
  }
  return url.toString();
};

const handleRazorpayCallback = asyncHandler(async (req, res) => {
  const clientOrigin = getSafeClientOrigin(req.query.clientOrigin);
  const successPath = getSafeRelativePath(req.query.successPath, "/articles/drafts");
  const failurePath = getSafeRelativePath(req.query.failurePath, "/checkout");

  const redirectWithFailure = (reason) =>
    res.redirect(
      302,
      buildClientRedirectUrl({
        clientOrigin,
        targetPath: failurePath,
        status: "failed",
        errorMessage: reason,
      })
    );

  const razorpayOrderId = req.body?.razorpay_order_id;
  const razorpayPaymentId = req.body?.razorpay_payment_id;
  const razorpaySignature = req.body?.razorpay_signature;

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    const errorPayload = req.body?.error || {};
    let metadata = {};
    try {
      metadata =
        typeof errorPayload.metadata === "string"
          ? JSON.parse(errorPayload.metadata)
          : (errorPayload.metadata || {});
    } catch {
      metadata = {};
    }
    const failedOrderId = razorpayOrderId || metadata.order_id;
    if (failedOrderId) {
      await Payment.updateOne(
        { razorpayOrderId: failedOrderId, status: { $ne: "paid" } },
        { $set: { status: "failed" } }
      );
    }
    const reason =
      errorPayload.description ||
      req.body?.["error[description]"] ||
      errorPayload.reason ||
      req.body?.["error[reason]"] ||
      "Payment failed or was cancelled.";
    return redirectWithFailure(reason);
  }

  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) {
    return redirectWithFailure("Payment record not found. Please try creating a new payment order.");
  }

  try {
    await verifyAndCompletePayment({
      payment,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });
    return res.redirect(
      302,
      buildClientRedirectUrl({
        clientOrigin,
        targetPath: successPath,
        status: "success",
      })
    );
  } catch (error) {
    console.error("Razorpay callback verification error:", error);
    return redirectWithFailure(error.message || "Payment verification failed. Please contact support.");
  }
});

const getMyPayments = asyncHandler(async (req, res) => {
  const { paymentId } = req.query;
  const { page, limit, skip } = getPagination(req.query);
  const filter = { userId: req.user.userId };
  const andFilters = [];
  if (paymentId) {
    const paymentIdConditions = [
      { razorpayPaymentId: { $regex: paymentId, $options: "i" } },
      { razorpayOrderId: { $regex: paymentId, $options: "i" } },
    ];
    if (mongoose.isValidObjectId(paymentId)) paymentIdConditions.push({ _id: paymentId });
    andFilters.push({ $or: paymentIdConditions });
  }
  if (andFilters.length) filter.$and = andFilters;
  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .populate("articleIds", "articleId articleTitle packageId")
      .populate("packageSummary.packageId", "packageName category")
      .populate("publisherSummary.publisherId", "publisherName category")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);
  res.status(200).json(new ApiResponse(200, {
    payments,
    pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
  }, "Payment history fetched successfully"));
});

const getAllPayments = asyncHandler(async (req, res) => {
  const { paymentId } = req.query;
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  const andFilters = [];
  if (paymentId) {
    const paymentIdConditions = [
      { razorpayPaymentId: { $regex: paymentId, $options: "i" } },
      { razorpayOrderId: { $regex: paymentId, $options: "i" } },
    ];
    if (mongoose.isValidObjectId(paymentId)) paymentIdConditions.push({ _id: paymentId });
    andFilters.push({ $or: paymentIdConditions });
  }
  if (andFilters.length) filter.$and = andFilters;

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .populate({
        path: "userId",
        select: "name email",
      })
      .populate({
        path: "articleIds",
        select: "articleId articleTitle packageId",
      })
      .populate({
        path: "packageSummary.packageId",
        select: "packageName category",
      })
      .populate({
        path: "publisherSummary.publisherId",
        select: "publisherName category",
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  res.status(200).json(new ApiResponse(200, {
    payments,
    pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
  }, "All payment history fetched successfully"));
});

module.exports = { createPaymentOrder, verifyPayment, handleRazorpayCallback, getMyPayments, getAllPayments };
