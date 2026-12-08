import {
  ArrowDown,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FilePlus2,
  MoreHorizontal,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import { useAuth } from "../context/AuthContext";
import SubmissionProgress from "../components/ui/SubmissionProgress";
import { errorMessage } from "../lib/api";
import { createArticle } from "../services/articleService";
import { getActivePackages, getActivePublishers } from "../services/packageService";

const initialAuthor = {
  name: "",
  email: "",
  phone: "",
};

export default function CreateArticlePage() {
  // ======================================
  // STATE
  // ======================================

  const [author, setAuthor] = useState(initialAuthor);
  const [packages, setPackages] = useState([]);
  const [publishers, setPublishers] = useState([]);
  const [selected, setSelected] = useState({});
  const [selectedPublishers, setSelectedPublishers] = useState({});
  const [expanded, setExpanded] = useState({});
  const [expandedPublishers, setExpandedPublishers] = useState({});
  const [catalogueMode, setCatalogueMode] = useState("packages");
  const [priceSort, setPriceSort] = useState("asc");
  const [publisherFilters, setPublisherFilters] = useState({
    category: "",
    subCategory: "",
    tag: "",
    maxPrice: "",
  });
  const [mobilePublisherFiltersOpen, setMobilePublisherFiltersOpen] = useState(false);
  const [packagePage, setPackagePage] = useState(1);
  const [publisherPage, setPublisherPage] = useState(1);
  const [packagePagination, setPackagePagination] = useState({ total: 0, page: 1, limit: 10, totalPages: 0 });
  const [publisherPagination, setPublisherPagination] = useState({ total: 0, page: 1, limit: 10, totalPages: 0 });
  const [publisherFilterOptions, setPublisherFilterOptions] = useState({
    category: [],
    subCategory: [],
    tag: [],
    hasEmptyCategory: false,
    hasEmptySubCategory: false,
    hasEmptyTag: false,
  });
  const [quantity, setQuantity] = useState(1);

  const [step, setStep] = useState(1);
  const [loadingPackages, setLoadingPackages] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const catalogueSentinelRef = useRef(null);
  const catalogueRequestRef = useRef(false);
  const catalogueRequestIdRef = useRef(0);
  const catalogueAutoLoadPausedRef = useRef(false);

  // ======================================
  // NAVIGATION / AUTH
  // ======================================

  const navigate = useNavigate();
  const { user } = useAuth();

  const isAdmin = user?.role === "admin";

  // ======================================
  // REDIRECT ADMIN
  // ======================================

  useEffect(() => {
    if (isAdmin) {
      navigate("/admin", {
        replace: true,
      });
    }
  }, [isAdmin, navigate]);

  // ======================================
  // GET ACTIVE PACKAGES
  // ======================================

  useEffect(() => {
    let cancelled = false;
    const requestId = catalogueRequestIdRef.current + 1;
    catalogueRequestIdRef.current = requestId;
    const fetchCatalogue = async () => {
      catalogueRequestRef.current = true;
      if (packagePage === 1 && catalogueMode === "packages") setLoadingPackages(true);
      else if (publisherPage === 1 && catalogueMode === "publishers") setLoadingPackages(true);
      else setLoadingMore(true);
      try {
        if (catalogueMode === "packages") {
          const response = await getActivePackages({
            page: packagePage,
            sort: priceSort,
          });
          if (!cancelled) {
            setPackages((current) => packagePage === 1
              ? response.data.packages
              : [...current, ...response.data.packages.filter((item) => !current.some((existing) => existing._id === item._id))]);
            setPackagePagination(response.data.pagination);
            setPackagePage(response.data.pagination.page);
          }
        } else {
          const response = await getActivePublishers({
            page: publisherPage,
            sort: priceSort,
            ...publisherFilters,
          });
          if (!cancelled) {
            setPublishers((current) => publisherPage === 1
              ? response.data.publishers
              : [...current, ...response.data.publishers.filter((item) => !current.some((existing) => existing._id === item._id))]);
            setPublisherPagination(response.data.pagination);
            setPublisherPage(response.data.pagination.page);
            setPublisherFilterOptions(response.data.filterOptions);
          }
        }
      } catch (error) {
        if (!cancelled) {
          if (packagePage > 1 || publisherPage > 1) {
            catalogueAutoLoadPausedRef.current = true;
          }
          toast.error(errorMessage(error));
        }
      } finally {
        if (catalogueRequestIdRef.current === requestId) {
          catalogueRequestRef.current = false;
        }
        if (!cancelled) {
          setLoadingPackages(false);
          setLoadingMore(false);
        }
      }
    };
    fetchCatalogue();
    return () => {
      cancelled = true;
    };
  }, [catalogueMode, packagePage, publisherPage, priceSort, publisherFilters]);

  // ======================================
  // SELECTED ITEMS
  // ======================================

  const items = useMemo(
    () => Object.values(selected).map((pkg) => ({ ...pkg, quantity })),
    [selected, quantity],
  );

  const publisherItems = useMemo(
    () => Object.values(selectedPublishers).map((publisher) => ({ ...publisher, quantity })),
    [selectedPublishers, quantity],
  );

  const catalogueItems = useMemo(() => {
    return catalogueMode === "packages" ? packages : publishers;
  }, [catalogueMode, packages, publishers]);
  const cataloguePagination = catalogueMode === "packages" ? packagePagination : publisherPagination;

  useEffect(() => {
    const sentinel = catalogueSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        catalogueAutoLoadPausedRef.current = false;
        return;
      }
      if (
        entry.isIntersecting &&
        !catalogueAutoLoadPausedRef.current &&
        !catalogueRequestRef.current &&
        !loadingPackages &&
        !loadingMore &&
        cataloguePagination.page < cataloguePagination.totalPages
      ) {
        if (catalogueMode === "packages") {
          setPackagePage((current) => current + 1);
        } else {
          setPublisherPage((current) => current + 1);
        }
      }
    }, { rootMargin: "200px" });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [catalogueMode, cataloguePagination, loadingPackages, loadingMore, catalogueItems.length]);

  // ======================================
  // TOTAL
  // ======================================

  const total = useMemo(() => {
    const packageTotal = items.reduce((sum, item) => {
      const price = Number(item.price) || 0;
      const itemQuantity = Number(item.quantity) || 0;

      return sum + price * itemQuantity;
    }, 0);
    return packageTotal + publisherItems.reduce((sum, item) => {
      return sum + (Number(item.price) || 0) * (Number(item.quantity) || 0);
    }, 0);
  }, [items, publisherItems]);

  // ======================================
  // UPDATE AUTHOR
  // ======================================

  const updateAuthor = (field, value) => {
    setAuthor((current) => ({
      ...current,
      [field]: value,
    }));
  };

  // ======================================
  // AUTHOR INPUT
  // ======================================

  const text = (field, label, required = false) => (
    <label className="block label" key={field}>
      {label}

      <input
        required={required}
        className="field"
        value={author[field]}
        onChange={(event) =>
          updateAuthor(field, event.target.value)
        }
      />
    </label>
  );

  // ======================================
  // TOGGLE PACKAGE
  // ======================================

  const togglePackage = (item, checked) => {
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[item._id] = item;
      else delete next[item._id];
      return next;
    });
  };

  const togglePublisher = (item, checked) => {
    setSelectedPublishers((current) => {
      const next = { ...current };
      if (checked) next[item._id] = item;
      else delete next[item._id];
      return next;
    });
  };

  // ======================================
  // TOGGLE PACKAGE DETAILS
  // ======================================

  const toggleExpanded = (id) => {
    setExpanded((current) => ({
      ...current,
      [id]: !current[id],
    }));
  };

  const togglePublisherExpanded = (id) => {
    setExpandedPublishers((current) => ({
      ...current,
      [id]: !current[id],
    }));
  };

  // ======================================
  // VALIDATE AUTHOR
  // ======================================

  const validateAuthor = () => {
    const name = author.name.trim();
    const email = author.email.trim();
    const phone = author.phone.trim();

    if (!name) {
      toast.error("Please enter your full name.");
      return false;
    }

    if (!email) {
      toast.error("Please enter your email address.");
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(email)) {
      toast.error("Please enter a valid email address.");
      return false;
    }

    if (!phone) {
      toast.error("Please enter your phone number.");
      return false;
    }

    return true;
  };

  // ======================================
  // GO TO PACKAGE STEP
  // ======================================

  const handleNextStep = () => {
    if (!validateAuthor()) {
      return;
    }

    setStep(2);
  };

  // ======================================
  // SUBMIT ARTICLE
  // ======================================

  const submit = async (event) => {
    event.preventDefault();

    // Validate packages
    const selectedItems = catalogueMode === "packages" ? items : publisherItems;
    if (!selectedItems.length) {
      toast.error(catalogueMode === "packages" ? "Select at least one publication package." : "Select at least one individual publisher.");
      return;
    }

    // Validate quantity
    if (!Number.isInteger(quantity) || quantity < 1) {
      toast.error("Enter a quantity of at least 1.");
      return;
    }

    setBusy(true);

    try {
      const response = await createArticle({
        author: {
          name: author.name.trim(),
          email: author.email.trim(),
          phone: author.phone.trim(),
        },

        ...(catalogueMode === "packages"
          ? { packageItems: items.map((item) => ({ packageId: item._id, quantity })) }
          : {
            publisherSelection: {
              publisherIds: publisherItems.map((item) => item._id),
              quantity,
            },
          }),
      });

      toast.success(
        response?.message || "Article created successfully."
      );

      const articleIds = response?.data?.articleIds || [];
      const totalAmount = Number(
        response?.data?.totalAmount || total
      );

      if (!articleIds.length) {
        toast.error("Article IDs were not returned by the server.");
        return;
      }

      // Go to payment
      navigate("/checkout", {
        state: {
          articleIds,
          totalAmount,
          orderItems: selectedItems.map((item) => ({
            name: catalogueMode === "packages" ? item.packageName : item.publisherName,
            type: catalogueMode === "packages" ? "Package" : "Publisher",
            category: item.category || "",
            subCategory: item.subCategory || "",
            tag: item.tag || "",
            price: Number(item.price || 0),
            quantity,
          })),
        },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  // ======================================
  // RENDER
  // ======================================

  return (
    <div className="mx-auto max-w-4xl">
      {/* ======================================
          HEADER
      ====================================== */}

          <header className="relative isolate mb-6 overflow-hidden rounded-2xl border border-teal-100 bg-gradient-to-br from-white via-blue-50/70 to-teal-50/80 px-5 py-6 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 sm:px-7 sm:py-7">
            <div
              aria-hidden="true"
              className="absolute -right-12 -top-20 -z-10 h-56 w-56 rounded-full border-[28px] border-blue-100/50 dark:border-teal-900/40"
            />
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div className="min-w-0">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/80 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700 shadow-sm dark:border-slate-700 dark:bg-slate-900/80 dark:text-teal-300">
                  <FilePlus2 size={13} />
                  New article submission
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Start a new article
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                  Add your author details, choose publication options, and submit your article in a few guided steps.
                </p>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-white bg-white/80 px-4 py-3 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/80">
                <span className="rounded-lg bg-teal-100 p-2 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                  <UserRound size={18} />
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-800">Your submission</p>
                  <p className="mt-0.5 text-xs text-slate-500">One payment for your selection</p>
                </div>
              </div>
            </div>
          </header>

      {/* ======================================
          PROGRESS
      ====================================== */}

      <div className="mt-7">
        <SubmissionProgress currentStep={step} />
      </div>

      {/* ======================================
          FORM
      ====================================== */}

      <form
        className="space-y-6"
        onSubmit={submit}
      >
        {/* ======================================
            STEP 1
        ====================================== */}

        {step === 1 ? (
          <section className="card overflow-hidden border-blue-100 p-0 shadow-sm dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-blue-100 bg-gradient-to-r from-blue-50 via-white to-teal-50/70 px-5 py-4 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-blue-100 p-2.5 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  <UserRound size={19} />
                </span>
                <div>
                  <h2 className="font-bold text-slate-900">Author information</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Who should we contact about this submission?
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-blue-200 bg-white/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300">
                Step 1
              </span>
            </div>
            <div className="p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                {text("name", "Full name", true)}
                {text("email", "Email address", true)}
                {text("phone", "Phone number", true)}
              </div>
            </div>
          </section>
        ) : (
          /* ======================================
              STEP 2
          ====================================== */

          <section className="card p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">Publication options</h2>

                <p className="mt-1 text-sm text-slate-500">
                  {catalogueMode === "publishers"
                    ? "Selected publishers are included with each article. Set the article quantity below."
                    : "Check a package and use the arrow to view its details."}
                </p>
              </div>

              <span className="font-bold text-blue-700">
                Total: INR {total.toFixed(2)}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Publication options">
              <button
                type="button"
                role="tab"
                aria-selected={catalogueMode === "packages"}
                onClick={() => {
                  setMobilePublisherFiltersOpen(false);
                  setCatalogueMode("packages");
                }}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${catalogueMode === "packages" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
              >
                Publication packages
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={catalogueMode === "publishers"}
                onClick={() => {
                  setPublisherFilters({ category: "", subCategory: "", tag: "", maxPrice: "" });
                  setMobilePublisherFiltersOpen(false);
                  setCatalogueMode("publishers");
                }}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${catalogueMode === "publishers" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
              >
                Individual publishers
              </button>
            </div>

            {catalogueMode === "publishers" && (
              <div className="mt-5">
                <div className="flex items-center gap-2 sm:hidden">
                  <button
                    type="button"
                    onClick={() => setMobilePublisherFiltersOpen((current) => !current)}
                    className="btn-secondary min-h-10 px-3 py-2"
                    aria-label={mobilePublisherFiltersOpen ? "Hide publisher filters" : "Show publisher filters"}
                    aria-expanded={mobilePublisherFiltersOpen}
                    aria-controls="mobile-publisher-filters"
                  >
                    <MoreHorizontal size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPublisherPage(1);
                      setPriceSort((current) => current === "asc" ? "desc" : "asc");
                    }}
                    className="btn-secondary min-h-10 flex-1 justify-center px-3 py-2"
                    aria-label={`Sort publishers by price ${priceSort === "asc" ? "descending" : "ascending"}`}
                  >
                    <ArrowDownUp size={15} />
                    Price: {priceSort === "asc" ? "Low to high" : "High to low"}
                  </button>
                </div>
                <div
                  id="mobile-publisher-filters"
                  className={`${mobilePublisherFiltersOpen ? "grid" : "hidden"} mt-3 gap-4 sm:mt-0 sm:grid sm:grid-cols-5`}
                >
                  {[
                    ["category", "Category", "categories"],
                    ["subCategory", "Sub-category", "sub-categories"],
                    ["tag", "Tag", "tags"],
                  ].map(([field, label, pluralLabel]) => (
                    <label className="block label" key={field}>
                      {label}
                      <select
                        className="field"
                        value={publisherFilters[field]}
                        onChange={(event) => {
                          setPublisherPage(1);
                          setPublisherFilters((current) => ({ ...current, [field]: event.target.value }));
                        }}
                      >
                        <option value="">All {pluralLabel}</option>
                        {[
                          ...publisherFilterOptions[field],
                          ...(publisherFilterOptions[`hasEmpty${field[0].toUpperCase()}${field.slice(1)}`] ? ["__empty__"] : []),
                        ].map((option) => (
                          <option key={option} value={option}>{option === "__empty__" ? "Uncategorized" : option}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label className="block label">
                    Budget up to (INR)
                    <input
                      className="field"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Any price"
                      value={publisherFilters.maxPrice}
                      onChange={(event) => {
                        setPublisherPage(1);
                        setPublisherFilters((current) => ({ ...current, maxPrice: event.target.value }));
                      }}
                    />
                  </label>
                  <div className="hidden label sm:block">
                    <span>Price:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPublisherPage(1);
                        setPriceSort((current) => current === "asc" ? "desc" : "asc");
                      }}
                      className="btn-secondary mt-1.5 min-h-10 w-full justify-center px-3 py-2"
                      aria-label={`Sort publishers by price ${priceSort === "asc" ? "descending" : "ascending"}`}
                    >
                      <ArrowDownUp size={15} />
                      {priceSort === "asc" ? "Low to high" : "High to low"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ======================================
                LOADING
            ====================================== */}

            {loadingPackages ? (
              <p className="mt-5 text-sm text-slate-500">
                Loading packages...
              </p>
            ) : catalogueItems.length === 0 ? (
              <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                No {catalogueMode === "packages" ? "active publication packages" : "publishers matching these filters"} are available.
              </p>
            ) : (
              <>
                {/* ======================================
                    PACKAGE LIST
                ====================================== */}

                {catalogueMode === "packages" && <div className="mt-5 flex items-center justify-end">
                  <span className="mr-2 text-sm font-semibold text-slate-700">Price:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPackagePage(1);
                      setPriceSort((current) => current === "asc" ? "desc" : "asc");
                    }}
                    className="btn-secondary px-3 py-2"
                    aria-label={`Sort ${catalogueMode === "packages" ? "packages" : "publishers"} by price ${priceSort === "asc" ? "descending" : "ascending"}`}
                  >
                    <ArrowDownUp size={15} />
                    {priceSort === "asc" ? "Low to high" : "High to low"}
                  </button>
                </div>}

                <div className="mt-3 space-y-3 pr-2">
                  {catalogueItems.map((pkg) => {
                    const isPublisher = catalogueMode === "publishers";
                    const itemId = pkg._id;
                    const isSelected = Boolean(
                      isPublisher ? selectedPublishers[itemId] : selected[itemId]
                    );

                    const isExpanded = Boolean(
                      isPublisher ? expandedPublishers[itemId] : expanded[itemId]
                    );

                    return (
                      <div
                        key={pkg._id}
                        className={`rounded-xl border p-4 transition duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-[0_8px_22px_rgba(37,99,235,0.12)] ${
                          isSelected
                            ? "border-blue-300 bg-blue-50/50"
                            : "border-slate-200"
                        }`}
                      >
                        {/* PACKAGE HEADER */}

                        <div className="flex items-center gap-3">
                          {/* CHECKBOX */}

                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-blue-600"
                            checked={isSelected}
                            onChange={(event) =>
                              isPublisher
                                ? togglePublisher(pkg, event.target.checked)
                                : togglePackage(pkg, event.target.checked)
                            }
                          />

                          {/* PACKAGE INFO */}

                          <div className="min-w-0 flex-1">
                            {isPublisher ? (
                              <div className="mt-1 text-sm text-slate-500">
                                <p className="mt-1 font-bold text-slate-900">
                                  {pkg.publisherName}
                                </p>
                                <div className="flex flex-wrap gap-x-3 gap-y-1">
                                  <span>Category: {pkg.category || "-"}</span>
                                  <span>Sub-category: {pkg.subCategory || "-"}</span>
                                </div>
                                <span className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-100">
                                  Tag: {String(pkg.tag || "-").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 3).join(", ") || "-"}
                                  {String(pkg.tag || "").split(",").filter((tag) => tag.trim()).length > 3 && " ..."}
                                </span>
                              </div>
                            ) : (
                              <>
                                <p className="font-bold">
                                  {pkg.packageName}
                                </p>
                                <p className="mt-1 text-sm text-slate-500">
                                  {pkg.category}
                                </p>
                              </>
                            )}
                          </div>

                          {/* PRICE */}

                          <span className="font-bold text-blue-700">
                            INR{" "}
                            {Number(pkg.price || 0).toFixed(2)}
                          </span>

                          {/* EXPAND */}

                          <button
                            type="button"
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100"
                            onClick={() =>
                                  isPublisher ? togglePublisherExpanded(itemId) : toggleExpanded(itemId)
                            }
                            aria-label="Toggle package details"
                          >
                            {isExpanded ? (
                              <ArrowUp size={18} />
                            ) : (
                              <ArrowDown size={18} />
                            )}
                          </button>
                        </div>

                        {/* ======================================
                            PACKAGE DETAILS
                        ====================================== */}

                        {isExpanded && (
                          <div className="mt-4 border-t border-slate-200 pt-4">
                            <div className="space-y-3 text-sm text-slate-600">
                              {!isPublisher && (
                                <div>
                                  <p className="font-semibold text-slate-900">Package details</p>
                                  <p className="mt-1">
                                    <span className="font-medium">Category:</span>{" "}
                                    {pkg.category || "-"}
                                  </p>
                                </div>
                              )}

                              {/* MEDIA COVERAGE */}

                              {isPublisher ? (
                                <div className="space-y-2">
                                  <div>
                                    <p className="font-semibold text-slate-900">All tags</p>
                                    <div className="mt-1 flex flex-wrap gap-2">
                                      {String(pkg.tag || "").split(",").map((tag) => tag.trim()).filter(Boolean).map((tag) => (
                                        <span key={tag} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                                          {tag}
                                        </span>
                                      ))}
                                      {!pkg.tag && <span>-</span>}
                                    </div>
                                  </div>
                                  <div>
                                    <p className="font-semibold text-slate-900">Publisher links</p>
                                    {pkg.website ? (
                                      <a href={pkg.website} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-2 py-1 text-blue-600 transition hover:bg-blue-50 hover:pl-3 hover:text-blue-800 hover:underline">
                                        Website: {pkg.website}
                                      </a>
                                    ) : (
                                      <p>Website: -</p>
                                    )}
                                    {pkg.sampleReportLink ? (
                                      <a href={pkg.sampleReportLink} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-2 py-1 text-blue-600 transition hover:bg-blue-50 hover:pl-3 hover:text-blue-800 hover:underline">
                                        Reference link: {pkg.sampleReportLink}
                                      </a>
                                    ) : (
                                      <p>Reference link: -</p>
                                    )}
                                  </div>
                                </div>
                              ) : pkg.mediaCoverage?.length > 0 ? (
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    📰 Media Coverage & Demo Links
                                  </p>

                                  <div className="mt-2 space-y-2">
                                    {pkg.mediaCoverage.map(
                                      (media, index) => (
                                        <div
                                          key={`${pkg._id}-media-${index}`}
                                        >
                                          {media.sampleReportLink ? (
                                            <a
                                              href={
                                                media.sampleReportLink
                                              }
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-blue-600 transition hover:bg-blue-50 hover:pl-3 hover:text-blue-800 hover:underline"
                                            >
                                              {
                                                media.publisherName
                                              }

                                              <span className="text-xs">
                                                ↗
                                              </span>
                                            </a>
                                          ) : (
                                            <span className="text-slate-600">
                                              {
                                                media.publisherName
                                              }
                                            </span>
                                          )}
                                        </div>
                                      )
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <p className="text-slate-500">
                                  No media coverage details
                                  available.
                                </p>
                              )}
                            </div>

                            {/* SELECTED PACKAGE MESSAGE */}

                            {isSelected && (
                              <div className="mt-4 border-t border-slate-100 pt-4">
                                <div className="inline-flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-600">
                                  <FilePlus2 size={16} />

                                  {isPublisher ? "Publisher selected" : "Package selected"}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-sm text-slate-500">
                    Showing {catalogueItems.length} of {cataloguePagination.total} · {Object.keys(catalogueMode === "packages" ? selected : selectedPublishers).length} selected
                  </span>
                </div>
                <div ref={catalogueSentinelRef} className="min-h-2" aria-hidden="true" />
                {loadingMore && (
                  <p className="py-3 text-center text-sm text-slate-500">
                    Loading more {catalogueMode === "packages" ? "packages" : "publishers"}...
                  </p>
                )}
              </>
            )}
          </section>
        )}

        {/* ======================================
            NAVIGATION BUTTONS
        ====================================== */}

        <div className="sticky bottom-0 z-20 -mx-2 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-2 py-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95 sm:-mx-4 sm:px-4">
          {/* BACK / CANCEL */}

          {step === 1 ? (
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              className="btn-secondary"
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="btn-secondary"
            >
              <ArrowLeft size={17} />

              Back
            </button>
          )}

          {step === 2 && (
            <label className="flex flex-1 items-center justify-center gap-2 text-sm font-semibold text-slate-700">
              <span className="hidden sm:inline">Article quantity</span>
              <span className="sm:hidden">Qty</span>
              <input
                className="field mt-0 w-20 px-2.5 py-2 text-center"
                type="number"
                min="1"
                step="1"
                value={quantity}
                onChange={(event) =>
                  setQuantity(Number(event.target.value) || 0)
                }
                aria-label="Article quantity"
              />
            </label>
          )}

          {/* NEXT / SUBMIT */}

          {step === 1 ? (
            <button
              type="button"
              onClick={handleNextStep}
              className="btn-primary"
            >
              Choose packages

              <ArrowRight size={17} />
            </button>
          ) : (
            <button
              type="submit"
              disabled={
                busy ||
                loadingPackages ||
                !(catalogueMode === "packages" ? items.length : publisherItems.length)
              }
              className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? "Creating..."
                : "Continue to payment"}

              <ArrowRight size={17} />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}