import { useState, useEffect, useCallback, FormEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Search,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Copy,
  Check,
  RotateCcw,
  School as SchoolIcon,
  Utensils,
  MapPin,
  AlertCircle,
  HelpCircle,
  TrendingUp,
  Share2,
  BookOpen
} from "lucide-react";
import { School, MealItem, ReviewPersona, PERSONAS, PERSONAS as PersonaList } from "./types";

export default function App() {
  // Current active school state
  const [selectedSchool, setSelectedSchool] = useState<School | null>(() => {
    const saved = localStorage.getItem("selectedSchool");
    return saved ? JSON.parse(saved) : null;
  });

  // Date selection state
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());

  // Meal list for selected school and date
  const [meals, setMeals] = useState<MealItem[]>([]);
  const [activeMeal, setActiveMeal] = useState<MealItem | null>(null);
  const [isMealsLoading, setIsMealsLoading] = useState<boolean>(false);
  const [mealsError, setMealsError] = useState<string | null>(null);

  // Gemini review state
  const [selectedPersona, setSelectedPersona] = useState<ReviewPersona>("chef");
  const [review, setReview] = useState<string>("");
  const [isGeneratingReview, setIsGeneratingReview] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Review cache to prevent unnecessary repeat calls to Gemini
  // Key format: schoolCode_date_mealCode_persona
  const [reviewCache, setReviewCache] = useState<Record<string, string>>({});

  // School searching state
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<School[]>([]);
  const [isSearchingSchool, setIsSearchingSchool] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showSchoolModal, setShowSchoolModal] = useState<boolean>(false);

  // Clipboard copy feedback
  const [copiedReview, setCopiedReview] = useState<boolean>(false);
  const [copiedShare, setCopiedShare] = useState<boolean>(false);

  // Details expand toggles
  const [showOrigins, setShowOrigins] = useState<boolean>(false);
  const [showNutrition, setShowNutrition] = useState<boolean>(false);

  // Calendar render navigation month/year state
  const [calendarMonth, setCalendarMonth] = useState<number>(selectedDate.getMonth());
  const [calendarYear, setCalendarYear] = useState<number>(selectedDate.getFullYear());

  // Quick Demo Schools for onboarding
  const DEMO_SCHOOLS: School[] = [
    {
      atptOfcdcScCode: "B10",
      atptOfcdcScNm: "서울특별시교육청",
      sdSchulCode: "7010057",
      schulNm: "서울과학고등학교",
      orgAddr: "서울특별시 종로구 혜화로 63",
      schulKndScNm: "고등학교"
    },
    {
      atptOfcdcScCode: "T10",
      atptOfcdcScNm: "제주특별자치도교육청",
      sdSchulCode: "8140085",
      schulNm: "한림고등학교",
      orgAddr: "제주특별자치도 제주시 한림읍 한림상로 125",
      schulKndScNm: "고등학교"
    },
    {
      atptOfcdcScCode: "J10",
      atptOfcdcScNm: "경기도교육청",
      sdSchulCode: "7530849",
      schulNm: "경기고등학교",
      orgAddr: "경기도 수원시 영통구 광교중앙로 140",
      schulKndScNm: "고등학교"
    }
  ];

  // Utility: Format Date to YYYYMMDD
  const formatYYYYMMDD = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}${m}${d}`;
  };

  // Utility: Format Date for display
  const formatDisplayDate = (date: Date): string => {
    const days = ["일", "월", "화", "수", "목", "금", "토"];
    return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 (${days[date.getDay()]})`;
  };

  // Fetch meals when school or selected date changes
  useEffect(() => {
    if (!selectedSchool) return;

    const fetchMeals = async () => {
      setIsMealsLoading(true);
      setMealsError(null);
      setMeals([]);
      setActiveMeal(null);
      setReview("");
      setReviewError(null);

      const dateStr = formatYYYYMMDD(selectedDate);
      try {
        const response = await fetch(
          `/api/meal?officeCode=${selectedSchool.atptOfcdcScCode}&schoolCode=${selectedSchool.sdSchulCode}&date=${dateStr}`
        );
        if (!response.ok) {
          throw new Error("급식 데이터를 가져오지 못했습니다.");
        }
        const data: MealItem[] = await response.json();
        setMeals(data);

        if (data.length > 0) {
          // Default to Lunch (중식, mealCode "2"), otherwise the first available meal
          const lunch = data.find((m) => m.mealCode === "2");
          setActiveMeal(lunch || data[0]);
        }
      } catch (err: any) {
        console.error(err);
        setMealsError("나이스 API 연결 실패 또는 서버 에러가 발생했습니다.");
      } finally {
        setIsMealsLoading(false);
      }
    };

    fetchMeals();
  }, [selectedSchool, selectedDate]);

  // Handle Gemini Witty Review generation
  const generateReview = useCallback(async (meal: MealItem, persona: ReviewPersona, force = false) => {
    if (!selectedSchool) return;

    const cacheKey = `${selectedSchool.sdSchulCode}_${meal.date}_${meal.mealCode}_${persona}`;
    
    // Check cache unless forced to regenerate
    if (!force && reviewCache[cacheKey]) {
      setReview(reviewCache[cacheKey]);
      setReviewError(null);
      return;
    }

    setIsGeneratingReview(true);
    setReviewError(null);
    setReview("");

    try {
      const response = await fetch("/api/gemini/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName: selectedSchool.schulNm,
          mealName: meal.mealName,
          dishes: meal.dishes,
          persona,
        }),
      });

      if (!response.ok) {
        throw new Error("AI 한줄평 생성을 실패했습니다.");
      }

      const data = await response.json();
      setReview(data.review);
      
      // Update cache
      setReviewCache((prev) => ({
        ...prev,
        [cacheKey]: data.review,
      }));
    } catch (err: any) {
      console.error(err);
      setReviewError("Gemini AI를 통해 한줄평을 작성하는 도중 오류가 발생했습니다.");
    } finally {
      setIsGeneratingReview(false);
    }
  }, [selectedSchool, reviewCache]);

  // Auto-generate or load review when active meal or persona changes
  useEffect(() => {
    if (activeMeal) {
      generateReview(activeMeal, selectedPersona);
    } else {
      setReview("");
    }
  }, [activeMeal, selectedPersona, generateReview]);

  // Search School via API
  const handleSchoolSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearchingSchool(true);
    setSearchError(null);
    setSearchResults([]);

    try {
      const response = await fetch(`/api/school/search?name=${encodeURIComponent(searchQuery.trim())}`);
      if (!response.ok) {
        throw new Error("학교 검색 실패");
      }
      const data: School[] = await response.json();
      setSearchResults(data);
      if (data.length === 0) {
        setSearchError("검색 결과와 정확히 일치하는 학교가 없습니다. 이름을 확인해 주세요.");
      }
    } catch (err: any) {
      console.error(err);
      setSearchError("학교를 찾지 못했습니다. 잠시 후 다시 검색해 주세요.");
    } finally {
      setIsSearchingSchool(false);
    }
  };

  // Set selected school and store in localStorage
  const selectSchool = (school: School) => {
    setSelectedSchool(school);
    localStorage.setItem("selectedSchool", JSON.stringify(school));
    setSearchQuery("");
    setSearchResults([]);
    setSearchError(null);
    setShowSchoolModal(false);
    // Reset date to today for a fresh experience
    setSelectedDate(new Date());
  };

  // Onboarding Demo Select
  const selectDemoSchool = (school: School) => {
    selectSchool(school);
  };

  // Clipboard copy handler for review only
  const copyToClipboard = () => {
    if (!review) return;
    navigator.clipboard.writeText(review);
    setCopiedReview(true);
    setTimeout(() => setCopiedReview(false), 2000);
  };

  // Clipboard copy handler for fully formatted share message
  const copyShareMessage = () => {
    if (!activeMeal || !review || !selectedSchool) return;
    
    const activePersonaDetail = PERSONAS.find((p) => p.id === selectedPersona);
    const emoji = activePersonaDetail?.emoji || "💬";
    const name = activePersonaDetail?.name || "AI";

    const shareText = `[급식 AI 한줄평] ${emoji} ${name}\n🏫 ${selectedSchool.schulNm}\n📅 ${formatDisplayDate(selectedDate)} [${activeMeal.mealName}]\n🔥 칼로리: ${activeMeal.calories}\n\n🥗 주요 메뉴:\n${activeMeal.dishes.map((d) => `- ${d}`).join("\n")}\n\n💬 AI 평론:\n"${review}"\n\n나이스 급식 AI 리뷰어에서 작성됨 ✨`;

    navigator.clipboard.writeText(shareText);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  // Custom Calendar Helpers
  const daysInMonth = getDaysInMonth(calendarYear, calendarMonth);
  const firstDayIndex = getFirstDayOfMonth(calendarYear, calendarMonth);
  
  function getDaysInMonth(year: number, month: number) {
    return new Date(year, month + 1, 0).getDate();
  }

  function getFirstDayOfMonth(year: number, month: number) {
    return new Date(year, month, 1).getDay();
  }

  const navigateMonth = (direction: "prev" | "next") => {
    if (direction === "prev") {
      if (calendarMonth === 0) {
        setCalendarMonth(11);
        setCalendarYear((y) => y - 1);
      } else {
        setCalendarMonth((m) => m - 1);
      }
    } else {
      if (calendarMonth === 11) {
        setCalendarMonth(0);
        setCalendarYear((y) => y + 1);
      } else {
        setCalendarMonth((m) => m + 1);
      }
    }
  };

  const handleDateSelect = (dayNum: number) => {
    const newDate = new Date(calendarYear, calendarMonth, dayNum);
    setSelectedDate(newDate);
  };

  const jumpToToday = () => {
    const today = new Date();
    setSelectedDate(today);
    setCalendarMonth(today.getMonth());
    setCalendarYear(today.getFullYear());
  };

  // Sync calendar view month when selectedDate is forced to change outside calendar view
  useEffect(() => {
    setCalendarMonth(selectedDate.getMonth());
    setCalendarYear(selectedDate.getFullYear());
  }, [selectedDate]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 antialiased selection:bg-indigo-100 selection:text-indigo-900 pb-12">
      {/* HEADER BAR */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm shadow-indigo-600/20">
              <Utensils className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold font-display tracking-tight text-slate-900">나이스 급식 <span className="text-indigo-600">AI</span> 한줄평</h1>
                <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/10">
                  <Sparkles className="h-2.5 w-2.5" />
                  Gemini AI
                </span>
              </div>
              <p className="text-xs text-slate-500">전국 학교 급식 실시간 조회 및 유쾌한 AI 미식 평론</p>
            </div>
          </div>

          {selectedSchool && (
            <div className="flex items-center gap-2.5 bg-slate-100/80 rounded-xl p-1.5 pl-3 border border-slate-200">
              <div className="flex items-center gap-1.5">
                <SchoolIcon className="h-4 w-4 text-indigo-600" />
                <span className="text-sm font-semibold text-slate-800">{selectedSchool.schulNm}</span>
                <span className="text-[11px] text-slate-500 px-1.5 py-0.5 bg-slate-200 rounded-md">
                  {selectedSchool.schulKndScNm}
                </span>
              </div>
              <button
                id="btn-change-school-header"
                onClick={() => setShowSchoolModal(true)}
                className="text-xs bg-white text-slate-700 hover:text-slate-950 font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 shadow-xs hover:bg-slate-50 transition cursor-pointer"
              >
                학교 변경
              </button>
            </div>
          )}
        </div>
      </header>

      {/* CORE FRAMEWORK CONTAINER */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {!selectedSchool ? (
          /* ONBOARDING FLOW: IF NO SCHOOL SELECTED */
          <div className="max-w-3xl mx-auto mt-6">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-10 shadow-sm text-center relative overflow-hidden"
            >
              {/* Decorative accent colors */}
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-indigo-600" />
              
              <div className="mx-auto w-16 h-16 rounded-2xl bg-indigo-50 flex items-center justify-center mb-6 text-indigo-600">
                <Sparkles className="h-8 w-8 animate-pulse" />
              </div>

              <h2 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-slate-900 mb-3 leading-tight">
                오늘 우리 학교 급식, <br className="sm:hidden" />
                <span className="text-indigo-600 font-extrabold underline decoration-indigo-300 decoration-wavy">AI 평론가</span>는 어떻게 볼까? 🍳
              </h2>
              <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto mb-8 leading-relaxed">
                전국 모든 초·중·고교의 실시간 나이스 급식을 연동하여, 당일의 영양 가득한 메뉴를 조회하고 Google Gemini AI가 선사하는 맛깔나는 4가지 스타일의 맛 평론을 만나보세요.
              </p>

              {/* School Search Bar */}
              <form onSubmit={handleSchoolSearch} className="max-w-md mx-auto mb-10 relative">
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                    <Search className="h-5 w-5 text-slate-400" />
                  </div>
                  <input
                    id="input-school-search-onboarding"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="학교 이름을 입력해 보세요 (예: 한림고)"
                    className="block w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-11 pr-24 text-sm text-slate-950 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden transition"
                  />
                  <button
                    id="btn-school-search-onboarding"
                    type="submit"
                    disabled={isSearchingSchool}
                    className="absolute right-2 top-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
                  >
                    {isSearchingSchool ? "찾는 중..." : "학교 찾기"}
                  </button>
                </div>

                {searchError && (
                  <p className="mt-3 text-xs text-red-600 flex items-center justify-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {searchError}
                  </p>
                )}
              </form>

              {/* SEARCH RESULTS ON ONBOARDING */}
              {searchResults.length > 0 && (
                <div className="max-w-md mx-auto mb-10 text-left border border-slate-200 rounded-2xl bg-slate-50 overflow-hidden max-h-60 overflow-y-auto">
                  <div className="px-4 py-2 border-b border-slate-200 text-[11px] font-semibold text-slate-500 bg-slate-100">
                    검색 결과 {searchResults.length}개
                  </div>
                  {searchResults.map((school) => (
                    <button
                      key={school.sdSchulCode}
                      onClick={() => selectSchool(school)}
                      className="w-full text-left px-4 py-3 hover:bg-indigo-50/50 border-b border-slate-100 last:border-0 transition flex items-center justify-between group"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900 group-hover:text-indigo-800 transition">
                          {school.schulNm}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="h-3 w-3 inline" />
                          {school.orgAddr}
                        </div>
                      </div>
                      <span className="text-[10px] bg-slate-200 group-hover:bg-indigo-200 group-hover:text-indigo-900 text-slate-700 font-medium px-2 py-0.5 rounded transition shrink-0">
                        선택
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* DEMO JUMPSTART */}
              <div className="border-t border-slate-200 pt-8">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center justify-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-indigo-500" />
                  원클릭 가상 체험 (체험 학교 선택)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto">
                  {DEMO_SCHOOLS.map((school) => (
                    <button
                      key={school.sdSchulCode}
                      onClick={() => selectDemoSchool(school)}
                      className="text-left p-3.5 rounded-2xl bg-slate-50 hover:bg-indigo-50/40 hover:border-indigo-300 border border-slate-200 transition group cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-indigo-600 mb-1">{school.atptOfcdcScNm}</div>
                      <div className="text-sm font-bold text-slate-800 group-hover:text-indigo-900 transition mb-1 truncate">
                        {school.schulNm}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{school.orgAddr}</div>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        ) : (
          /* PRIMARY DASHBOARD LAYOUT */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* LEFT SIDEBAR: CALENDAR & SCHOOL SELECTOR (4 columns) */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              
              {/* MINI COMPACT CALENDAR PANEL */}
              <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-indigo-600" />
                    <span className="text-sm font-bold text-slate-800">날짜 선택</span>
                  </div>
                  <button
                    id="btn-jump-today"
                    onClick={jumpToToday}
                    className="text-xs font-semibold bg-slate-100 hover:bg-slate-200/80 text-slate-800 px-2.5 py-1.5 rounded-lg transition border border-slate-200 cursor-pointer"
                  >
                    오늘로 이동
                  </button>
                </div>

                {/* Calendar Grid Container */}
                <div className="border border-slate-100 rounded-2xl p-3 bg-slate-50/50">
                  {/* Month Selection Header */}
                  <div className="flex items-center justify-between mb-3">
                    <button
                      id="btn-calendar-prev-month"
                      onClick={() => navigateMonth("prev")}
                      className="p-1 rounded-lg hover:bg-slate-200/50 text-slate-600 transition cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="text-xs font-bold text-slate-800 font-display">
                      {calendarYear}년 {calendarMonth + 1}월
                    </span>
                    <button
                      id="btn-calendar-next-month"
                      onClick={() => navigateMonth("next")}
                      className="p-1 rounded-lg hover:bg-slate-200/50 text-slate-600 transition cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Day of Week Headers */}
                  <div className="grid grid-cols-7 gap-1 text-center mb-1">
                    {["일", "월", "화", "수", "목", "금", "토"].map((day, idx) => (
                      <span
                        key={day}
                        className={`text-[10px] font-bold py-1 ${
                          idx === 0 ? "text-red-500" : idx === 6 ? "text-blue-500" : "text-slate-400"
                        }`}
                      >
                        {day}
                      </span>
                    ))}
                  </div>

                  {/* Calendar Day Cells */}
                  <div className="grid grid-cols-7 gap-1">
                    {/* Padding cells for first week */}
                    {Array.from({ length: firstDayIndex }).map((_, idx) => (
                      <span key={`empty-${idx}`} className="h-8" />
                    ))}

                    {/* True day cells */}
                    {Array.from({ length: daysInMonth }).map((_, idx) => {
                      const dayNum = idx + 1;
                      const isSelected =
                        selectedDate.getDate() === dayNum &&
                        selectedDate.getMonth() === calendarMonth &&
                        selectedDate.getFullYear() === calendarYear;
                      
                      const today = new Date();
                      const isToday =
                        today.getDate() === dayNum &&
                        today.getMonth() === calendarMonth &&
                        today.getFullYear() === calendarYear;

                      const isSunday = (firstDayIndex + idx) % 7 === 0;
                      const isSaturday = (firstDayIndex + idx) % 7 === 6;

                      return (
                        <button
                          key={`day-${dayNum}`}
                          onClick={() => handleDateSelect(dayNum)}
                          className={`h-8 w-full rounded-lg text-xs font-semibold flex flex-col items-center justify-center relative transition cursor-pointer group ${
                            isSelected
                              ? "bg-indigo-600 text-white font-bold shadow-xs"
                              : isToday
                              ? "bg-indigo-50 text-indigo-900 border border-indigo-200 font-semibold"
                              : "hover:bg-slate-100 text-slate-700"
                          }`}
                        >
                          <span
                            className={
                              isSelected
                                ? ""
                                : isSunday
                                ? "text-red-500"
                                : isSaturday
                                ? "text-blue-500"
                                : ""
                            }
                          >
                            {dayNum}
                          </span>
                          {/* Cute micro indicator for today when not selected */}
                          {isToday && !isSelected && (
                            <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-indigo-600" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 p-3 rounded-2xl bg-indigo-50/40 border border-indigo-100 flex items-start gap-2">
                  <HelpCircle className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" />
                  <div className="text-[11px] text-indigo-800 leading-relaxed">
                    급식 정보는 주말 및 공휴일, 방학 기간에는 조회되지 않을 수 있습니다. 달력에서 평일 날짜를 선택해 식단을 확인하세요!
                  </div>
                </div>
              </div>

              {/* SCHOOL QUICK DETAILS PANEL */}
              <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <SchoolIcon className="h-4 w-4 text-slate-500" />
                    학교 정보
                  </h3>
                  <button
                    id="btn-school-change-card"
                    onClick={() => setShowSchoolModal(true)}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 underline"
                  >
                    학교 검색
                  </button>
                </div>

                <div className="space-y-3.5">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">소속 교육청</span>
                    <span className="text-xs font-semibold text-slate-700">{selectedSchool.atptOfcdcScNm}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">학교명</span>
                    <span className="text-sm font-bold text-slate-800">{selectedSchool.schulNm}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">학교 도로명 주소</span>
                    <div className="flex items-start gap-1 mt-0.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="text-xs text-slate-600 leading-relaxed">{selectedSchool.orgAddr}</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">식단 데이터 출처</span>
                    <span className="text-xs text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-semibold border border-emerald-100">나이스(NEIS) 교육정보개방포털</span>
                  </div>
                </div>
              </div>

            </div>

            {/* RIGHT MAIN PANEL: MEALS & REVIEWS (8 columns) */}
            <div className="lg:col-span-8 flex flex-col gap-6">
              
              {/* ACTIVE DATE BANNER */}
              <div className="bg-slate-900 text-slate-100 rounded-3xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm relative overflow-hidden">
                <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-48 h-48 rounded-full bg-gradient-to-tr from-slate-800 to-indigo-500/20 opacity-40 blur-2xl" />
                
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white">
                    <CalendarIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">선택된 급식 일자</div>
                    <div className="text-base sm:text-lg font-bold font-display">{formatDisplayDate(selectedDate)}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    id="btn-prev-day"
                    onClick={() => {
                      const prev = new Date(selectedDate);
                      prev.setDate(prev.getDate() - 1);
                      setSelectedDate(prev);
                    }}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold px-3 py-2 rounded-xl transition cursor-pointer"
                    title="어제 급식"
                  >
                    어제 급식
                  </button>
                  <button
                    id="btn-next-day"
                    onClick={() => {
                      const next = new Date(selectedDate);
                      next.setDate(next.getDate() + 1);
                      setSelectedDate(next);
                    }}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold px-3 py-2 rounded-xl transition cursor-pointer"
                    title="내일 급식"
                  >
                    내일 급식
                  </button>
                </div>
              </div>

              {/* MEALS AND DISHES BLOCK */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs">
                {isMealsLoading ? (
                  /* Loading Skeletons */
                  <div className="space-y-6 py-10">
                    <div className="flex gap-2">
                      <div className="h-10 bg-stone-100 animate-pulse rounded-lg w-20" />
                      <div className="h-10 bg-slate-100 animate-pulse rounded-lg w-20" />
                      <div className="h-10 bg-slate-100 animate-pulse rounded-lg w-20" />
                    </div>
                    <div className="space-y-3">
                      <div className="h-6 bg-slate-100 animate-pulse rounded-md w-1/4" />
                      <div className="h-4 bg-slate-100 animate-pulse rounded-md w-full" />
                      <div className="h-4 bg-slate-100 animate-pulse rounded-md w-5/6" />
                      <div className="h-4 bg-slate-100 animate-pulse rounded-md w-3/4" />
                    </div>
                  </div>
                ) : mealsError ? (
                  /* Error Card */
                  <div className="text-center py-12">
                    <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-3" />
                    <h3 className="text-base font-bold text-slate-800">급식 데이터를 조회할 수 없습니다</h3>
                    <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">{mealsError}</p>
                    <button
                      id="btn-retry-meals"
                      onClick={() => setSelectedDate(new Date(selectedDate))}
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> 다시 시도
                    </button>
                  </div>
                ) : meals.length === 0 ? (
                  /* Empty state: No meal scheduled */
                  <div className="text-center py-16">
                    <div className="h-20 w-20 bg-indigo-50 rounded-full flex items-center justify-center mx-auto mb-4 text-indigo-600 text-3xl">
                      🏝️
                    </div>
                    <h3 className="text-lg font-bold text-slate-800 leading-snug">오늘은 급식 일정이 없어요</h3>
                    <p className="text-xs sm:text-sm text-slate-500 mt-2 max-w-sm mx-auto leading-relaxed">
                      주말이거나 방학, 재량휴업일 등 급식실을 운영하지 않는 날일 수 있습니다. 다른 평일 날짜를 조회해 보세요!
                    </p>
                    <div className="mt-6 flex justify-center gap-3">
                      <button
                        id="btn-goto-monday"
                        onClick={() => {
                          const currentDay = selectedDate.getDay();
                          const offsetToMonday = currentDay === 0 ? 1 : currentDay === 6 ? 2 : 0;
                          if (offsetToMonday > 0) {
                            const mon = new Date(selectedDate);
                            mon.setDate(mon.getDate() + offsetToMonday);
                            setSelectedDate(mon);
                          } else {
                            // Find next monday
                            const mon = new Date(selectedDate);
                            mon.setDate(mon.getDate() + (8 - currentDay));
                            setSelectedDate(mon);
                          }
                        }}
                        className="text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-xl shadow-xs transition cursor-pointer"
                      >
                        가까운 평일로 이동
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Active Meal display */
                  <div>
                    {/* Meal Tabs (Breakfast, Lunch, Dinner) */}
                    <div className="flex gap-2 p-1 bg-slate-100 rounded-xl max-w-md mb-6">
                      {meals.map((meal) => (
                        <button
                          key={meal.mealCode}
                          onClick={() => {
                            setActiveMeal(meal);
                            // Clear expanded details on tab switch
                            setShowOrigins(false);
                            setShowNutrition(false);
                          }}
                          className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                            activeMeal?.mealCode === meal.mealCode
                              ? "bg-white text-indigo-950 shadow-xs"
                              : "text-slate-500 hover:text-slate-800 hover:bg-white/40"
                          }`}
                        >
                          <Utensils className="h-3.5 w-3.5 shrink-0" />
                          {meal.mealName}
                        </button>
                      ))}
                    </div>

                    {activeMeal && (
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                        {/* Dishes list */}
                        <div className="md:col-span-7">
                          <div className="flex items-center justify-between gap-4 mb-4">
                            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                              <span>🍽️</span> {activeMeal.mealName} 식단표
                            </h4>
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-600/10">
                              🔥 {activeMeal.calories}
                            </span>
                          </div>

                          {/* Beautiful dishes checklist */}
                          <div className="bg-slate-50 border border-slate-200/50 rounded-2xl p-4 space-y-2.5">
                            {activeMeal.dishes.map((dish, i) => (
                              <div
                                key={`${dish}-${i}`}
                                className="flex items-center gap-3 py-1.5 border-b border-slate-200/40 last:border-0"
                              >
                                <span className="h-2 w-2 rounded-full bg-indigo-600" />
                                <span className="text-sm font-semibold text-slate-800">{dish}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Additional info side triggers */}
                        <div className="md:col-span-5 space-y-3.5">
                          {/* Origins accordion */}
                          <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/20">
                            <button
                              id="btn-toggle-origins"
                              onClick={() => setShowOrigins(!showOrigins)}
                              className="w-full px-4 py-3 text-left hover:bg-slate-50 transition flex items-center justify-between cursor-pointer"
                            >
                              <span className="text-xs font-bold text-slate-700">🌾 원산지 정보</span>
                              <span className="text-xs text-slate-400">{showOrigins ? "닫기" : "보기"}</span>
                            </button>
                            <AnimatePresence>
                              {showOrigins && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: "auto", opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  className="border-t border-slate-200 bg-white"
                                >
                                  <div className="p-4 text-xs text-slate-600 max-h-48 overflow-y-auto space-y-1.5 leading-relaxed">
                                    {activeMeal.origins.length > 0 ? (
                                      activeMeal.origins.map((org, idx) => <p key={idx}>{org}</p>)
                                    ) : (
                                      <p className="text-slate-400">원산지 정보가 기록되지 않았습니다.</p>
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {/* Nutrition accordion */}
                          <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/20">
                            <button
                              id="btn-toggle-nutrition"
                              onClick={() => setShowNutrition(!showNutrition)}
                              className="w-full px-4 py-3 text-left hover:bg-slate-50 transition flex items-center justify-between cursor-pointer"
                            >
                              <span className="text-xs font-bold text-slate-700">📊 영양성분 정보</span>
                              <span className="text-xs text-slate-400">{showNutrition ? "닫기" : "보기"}</span>
                            </button>
                            <AnimatePresence>
                              {showNutrition && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: "auto", opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  className="border-t border-slate-200 bg-white"
                                >
                                  <div className="p-4 text-xs text-slate-600 max-h-48 overflow-y-auto space-y-1.5 leading-relaxed">
                                    {activeMeal.nutrition.length > 0 ? (
                                      activeMeal.nutrition.map((nut, idx) => <p key={idx}>{nut}</p>)
                                    ) : (
                                      <p className="text-slate-400">영양성분 정보가 기록되지 않았습니다.</p>
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* GEMINI AI REVIEW BOARD */}
              {activeMeal && !isMealsLoading && (
                <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs relative overflow-hidden">
                  {/* Decorative background visual sparkles */}
                  <div className="absolute right-0 bottom-0 pointer-events-none translate-x-12 translate-y-12 w-64 h-64 rounded-full bg-indigo-50/40 blur-3xl -z-10" />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-indigo-500 animate-spin-slow" />
                      <h3 className="text-base font-extrabold text-slate-900 font-display">Gemini AI의 급식 한줄평</h3>
                    </div>
                    <p className="text-xs text-slate-500">Google Gemini AI가 들려주는 유쾌하고 실감 나는 급식 평가!</p>
                  </div>

                  {/* Persona selectors */}
                  <div className="mb-6">
                    <span className="text-xs font-bold text-slate-500 block mb-2.5">평론가 스타일 선택</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {PersonaList.map((p) => {
                        const isSelected = selectedPersona === p.id;
                        return (
                          <button
                            key={p.id}
                            id={`btn-persona-${p.id}`}
                            onClick={() => setSelectedPersona(p.id)}
                            className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between h-24 relative group cursor-pointer ${
                              isSelected
                                ? "bg-indigo-600 border-indigo-600 text-white shadow-sm shadow-indigo-600/20"
                                : "bg-slate-50/50 hover:bg-slate-50 border-slate-200 text-slate-800"
                            }`}
                          >
                            <span className="text-xl">{p.emoji}</span>
                            <div>
                              <div className="text-xs font-extrabold leading-tight">{p.name}</div>
                              <div className={`text-[9px] mt-0.5 leading-tight ${isSelected ? "text-indigo-100" : "text-slate-400"}`}>
                                {p.role}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active persona description */}
                    <div className="mt-3 text-xs text-indigo-800 italic px-3 py-2 bg-indigo-50/40 border border-indigo-100 rounded-xl">
                      💡 {PersonaList.find((p) => p.id === selectedPersona)?.description}
                    </div>
                  </div>

                  {/* Generated output box */}
                  <div className="relative min-h-36 bg-indigo-50/30 border border-indigo-100 rounded-2xl p-5 mb-5 flex flex-col justify-between">
                    {isGeneratingReview ? (
                      /* Thinking state animation */
                      <div className="flex flex-col items-center justify-center py-10 my-auto text-center">
                        <div className="flex items-center gap-1.5 mb-3">
                          <span className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-bounce delay-100" />
                          <span className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-bounce delay-200" />
                          <span className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-bounce delay-300" />
                        </div>
                        <p className="text-xs text-slate-500 font-medium">
                          {selectedPersona === "chef" && "🍳 대가가 급식 꿀조합을 연구하고 있습니다..."}
                          {selectedPersona === "teen" && "⚡ 인싸가 대박 오지는 멘트를 고민 중입니다..."}
                          {selectedPersona === "critic" && "🍷 미식가 평론가가 고급 어휘를 고르는 중입니다..."}
                          {selectedPersona === "mom" && "❤️ 어머니가 따뜻하고 든든한 덕담을 채우는 중입니다..."}
                        </p>
                      </div>
                    ) : reviewError ? (
                      /* Error display */
                      <div className="flex flex-col items-center justify-center py-8 text-center my-auto">
                        <AlertCircle className="h-10 w-10 text-red-500 mb-2" />
                        <p className="text-xs font-semibold text-slate-700">{reviewError}</p>
                        <button
                          id="btn-retry-review"
                          onClick={() => generateReview(activeMeal, selectedPersona, true)}
                          className="mt-3 inline-flex items-center gap-1 text-xs bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold px-2.5 py-1.5 rounded-lg transition shadow-xs cursor-pointer"
                        >
                          다시 요청하기
                        </button>
                      </div>
                    ) : review ? (
                      /* Review Text Display */
                      <div className="my-auto">
                        <span className="text-3xl text-indigo-500/30 font-serif absolute top-3 left-4 leading-none">“</span>
                        <p className="text-sm sm:text-base font-semibold font-sans text-slate-800 leading-relaxed px-4 py-3 italic">
                          {review}
                        </p>
                        <span className="text-3xl text-indigo-500/30 font-serif absolute bottom-3 right-4 leading-none">”</span>
                      </div>
                    ) : (
                      /* Fallback waiting */
                      <div className="flex flex-col items-center justify-center py-10 my-auto text-center">
                        <Sparkles className="h-6 w-6 text-slate-300 mb-2" />
                        <p className="text-xs text-slate-400">급식을 선택하면 AI 한줄평이 시작됩니다.</p>
                      </div>
                    )}

                    {/* Action buttons footer */}
                    {review && !isGeneratingReview && (
                      <div className="flex flex-wrap items-center justify-between border-t border-slate-200 pt-4 mt-4 gap-2.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-600 flex items-center gap-1 bg-slate-200/50 px-2 py-1 rounded">
                            평가자: {PersonaList.find((p) => p.id === selectedPersona)?.name}
                          </span>
                          <button
                            id="btn-regenerate-review"
                            onClick={() => generateReview(activeMeal, selectedPersona, true)}
                            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 font-semibold px-2 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded transition cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" /> 다시 평가하기
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            id="btn-copy-review"
                            onClick={copyToClipboard}
                            className="inline-flex items-center gap-1 text-xs text-slate-700 font-bold bg-white hover:bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 shadow-xs transition cursor-pointer"
                          >
                            {copiedReview ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" /> 복사됨!
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 text-slate-500" /> 문장 복사
                              </>
                            )}
                          </button>

                          <button
                            id="btn-share-review"
                            onClick={copyShareMessage}
                            className="inline-flex items-center gap-1 text-xs text-white bg-indigo-600 hover:bg-indigo-700 border border-indigo-600 rounded-xl px-3 py-1.5 shadow-sm font-bold transition cursor-pointer"
                          >
                            {copiedShare ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-indigo-200" /> 공유 메시지 복사 완료!
                              </>
                            ) : (
                              <>
                                <Share2 className="h-3.5 w-3.5 text-indigo-100" /> SNS 공유용 복사
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

            </div>
          </div>
        )}
      </main>

      {/* DIALOG/MODAL FOR SCHOOL SEARCH */}
      <AnimatePresence>
        {showSchoolModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-3xl w-full max-w-lg overflow-hidden border border-slate-200 shadow-xl"
            >
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <h3 className="text-base font-extrabold text-slate-900 font-display flex items-center gap-2">
                  <SchoolIcon className="h-5 w-5 text-indigo-600" /> 학교 변경하기
                </h3>
                <button
                  id="btn-close-school-modal"
                  onClick={() => setShowSchoolModal(false)}
                  className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 font-bold transition cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-6">
                <form onSubmit={handleSchoolSearch} className="mb-5">
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                      <Search className="h-4.5 w-4.5 text-slate-400" />
                    </div>
                    <input
                      id="input-school-search-modal"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="학교명 검색 (예: 제주제일고)"
                      className="block w-full rounded-2xl border border-slate-300 bg-white py-3 pl-10 pr-24 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden transition"
                      autoFocus
                    />
                    <button
                      id="btn-school-search-modal"
                      type="submit"
                      disabled={isSearchingSchool}
                      className="absolute right-2 top-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 text-xs font-semibold shadow-xs transition cursor-pointer"
                    >
                      {isSearchingSchool ? "검색 중" : "검색"}
                    </button>
                  </div>

                  {searchError && (
                    <p className="mt-3 text-xs text-red-600 flex items-center gap-1 justify-center">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {searchError}
                    </p>
                  )}
                </form>

                {/* Suggestions / Results */}
                <div className="max-h-72 overflow-y-auto space-y-2 border border-slate-100 rounded-2xl bg-slate-50 p-2 empty:hidden">
                  {searchResults.map((school) => (
                    <button
                      key={school.sdSchulCode}
                      onClick={() => selectSchool(school)}
                      className="w-full text-left p-3 rounded-xl bg-white hover:bg-indigo-50/50 border border-slate-200/60 hover:border-indigo-200 transition flex items-center justify-between group cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-extrabold text-slate-900 group-hover:text-indigo-800 transition">
                          {school.schulNm}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                          <MapPin className="h-3 w-3 inline" />
                          {school.orgAddr}
                        </div>
                      </div>
                      <span className="text-[10px] bg-slate-100 text-slate-600 group-hover:bg-indigo-600 group-hover:text-white font-bold px-2 py-1 rounded transition">
                        선택
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
