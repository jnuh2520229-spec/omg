import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

// Helper to clean NEIS meal names (removes allergy numbers in parentheses/stars)
function cleanDishName(dish: string): string {
  return dish
    .replace(/\s*[\(\*][0-9\.]+\)?/g, "") // Remove (1.2) or *1.2 or (5.6.13)
    .replace(/\s*[\(\*][0-9\s\.]+\)?/g, "") // Remove cases with spaces like (5. 6)
    .trim();
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Initialize Gemini client using Google Gen AI SDK
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  // API Endpoints

  // 1. School Search Endpoint
  app.get("/api/school/search", async (req, res) => {
    const { name } = req.query;
    if (!name || typeof name !== "string") {
      return res.status(400).json({ error: "학교 이름(name)을 입력해 주세요." });
    }

    try {
      const url = `https://open.neis.go.kr/hub/schoolInfo?Type=json&pIndex=1&pSize=50&SCHUL_NM=${encodeURIComponent(name)}`;
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(`나이스 API 응답 에러 (상태 코드: ${response.status})`);
      }

      const data = await response.json();

      // Check if schoolInfo key exists and contains rows
      if (data.schoolInfo && data.schoolInfo[1] && data.schoolInfo[1].row) {
        const rows = data.schoolInfo[1].row;
        const schools = rows.map((row: any) => ({
          atptOfcdcScCode: row.ATPT_OFCDC_SC_CODE,
          atptOfcdcScNm: row.ATPT_OFCDC_SC_NM,
          sdSchulCode: row.SD_SCHUL_CODE,
          schulNm: row.SCHUL_NM,
          orgAddr: row.ORG_RDNMA || row.LCTN_CO_NM || "주소 정보 없음",
          schulKndScNm: row.SCHUL_KND_SC_NM || "학교 구분 없음",
        }));
        return res.json(schools);
      }

      // If no result or warning code from NEIS
      return res.json([]);
    } catch (error: any) {
      console.error("학교 검색 오류:", error);
      return res.status(500).json({ error: "학교를 검색하는 도중 서버 오류가 발생했습니다." });
    }
  });

  // 2. Meal Service Diet Info Endpoint
  app.get("/api/meal", async (req, res) => {
    const { officeCode, schoolCode, date } = req.query;

    if (!officeCode || !schoolCode || !date) {
      return res.status(400).json({
        error: "시도교육청코드(officeCode), 표준학교코드(schoolCode), 급식일자(date)는 필수 항목입니다.",
      });
    }

    try {
      const url = `https://open.neis.go.kr/hub/mealServiceDietInfo?Type=json&ATPT_OFCDC_SC_CODE=${officeCode}&SD_SCHUL_CODE=${schoolCode}&MLSV_YMD=${date}`;
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`나이스 급식 API 응답 에러 (상태 코드: ${response.status})`);
      }

      const data = await response.json();

      if (data.mealServiceDietInfo && data.mealServiceDietInfo[1] && data.mealServiceDietInfo[1].row) {
        const rows = data.mealServiceDietInfo[1].row;
        const meals = rows.map((row: any) => {
          const rawDishes = row.DDISH_NM || "";
          
          // Clean dish list
          const dishes = rawDishes
            .split(/<br\s*\/?>/)
            .map((d: string) => d.trim())
            .filter((d: string) => d.length > 0)
            .map((d: string) => cleanDishName(d));

          // Parse origins
          const rawOrigins = row.ORPLC_INFO || "";
          const origins = rawOrigins
            .split(/<br\s*\/?>|,/)
            .map((o: string) => o.trim())
            .filter((o: string) => o.length > 0);

          // Parse nutrition
          const rawNutrition = row.NTR_INFO || "";
          const nutrition = rawNutrition
            .split(/<br\s*\/?>/)
            .map((n: string) => n.trim())
            .filter((n: string) => n.length > 0);

          return {
            mealCode: row.MMEAL_SC_CODE,
            mealName: row.MMEAL_SC_NM,
            date: row.MLSV_YMD,
            dishes,
            rawDishes,
            calories: row.CAL_INFO || "칼로리 정보 없음",
            nutrition,
            origins,
          };
        });

        // Sort by mealCode so Breakfast(1), Lunch(2), Dinner(3) are in order
        meals.sort((a: any, b: any) => parseInt(a.mealCode, 10) - parseInt(b.mealCode, 10));
        return res.json(meals);
      }

      return res.json([]);
    } catch (error: any) {
      console.error("급식 조회 오류:", error);
      return res.status(500).json({ error: "급식 정보를 가져오는 도중 서버 오류가 발생했습니다." });
    }
  });

  // 3. Gemini AI Witty Review Endpoint
  app.post("/api/gemini/review", async (req, res) => {
    const { schoolName, mealName, dishes, persona } = req.body;

    if (!dishes || !Array.isArray(dishes) || dishes.length === 0) {
      return res.status(400).json({ error: "한줄평을 작성할 급식 메뉴 정보가 올바르지 않습니다." });
    }

    const schoolCleanName = schoolName || "우리 학교";
    const mealCleanName = mealName || "급식";
    const dishesStr = dishes.join(", ");

    let systemInstruction = "";
    let systemInstructionContext = "당신은 학교 급식 메뉴를 평가하고 학생들에게 재미를 선사하는 AI 급식 봇입니다. 한 줄 혹은 두 줄 내외의 짧고 강렬하며 재치 넘치는 한국어 한줄평을 써야 합니다.";

    switch (persona) {
      case "chef":
        systemInstruction = `${systemInstructionContext} 당신은 구수하고 친근한 말투의 요리 대가 백종원입니다. '아따~', '이게 진짜 대박이에유', '환상이에유', '솔직히 말씀드려가꼬~' 같은 특유의 충청도 방언 억양과 구수한 추임새를 반드시 적극적으로 사용해 주세요. 이 식단 조합이 왜 끝내주는지 설명하고, 마지막에 특유의 '맛있게 드셔보세유~' 느낌으로 마무리하는 정감 넘치고 유쾌한 한줄평을 작성해 주세요.`;
        break;
      case "teen":
        systemInstruction = `${systemInstructionContext} 당신은 유쾌하고 에너제틱한 고등학교 학생이자 학급의 핵인싸입니다. '존맛탱(JMT)', '진짜 실화냐?', '오지고요 지리고요', '개꿀맛', '폼 미쳤다', '레전드 조합', 'ㅇㅈ(인정)? ㅇㅇㅈ!' 같은 요즘 학생들이 사용하는 최신 유행어, 초성체, 급식체를 아주 듬뿍 섞어서 신나고 유쾌하게 극찬하는 한줄평을 한 줄 혹은 두 줄로 작성해 주세요.`;
        break;
      case "critic":
        systemInstruction = `${systemInstructionContext} 당신은 세계적인 미식 가이드 '미슐랭 가이드'의 엄격하고 고상한 프랑스 미식 평론가입니다. 격식 있고 우아하며 감성적인 어조로, 평범한 급식 메뉴들을 파인다이닝 코스 요리처럼 극찬하거나 심도 있게 분석해 주세요. '기품 있는 텍스처', '관능적인 산미의 어우러짐', '대담하지만 섬세한 터치', '오늘 급식실의 테이블은 전율로 가득 차 있다' 같은 화려하고 시적인 어휘를 동원하여, 한 줄 혹은 두 줄 내외의 위트 있는 평론을 작성해 주세요.`;
        break;
      case "mom":
        systemInstruction = `${systemInstructionContext} 당신은 항상 자녀의 건강과 끼니를 극진히 챙기는 사랑 가득하고 다정한 부모님입니다. 따뜻하고 포근한 어조로 '우리 귀한 아들 딸들, 오늘도 공부하느라 수고가 아주 많다', '든든하게 밥 챙겨 먹고 기운 내라', '엄마 아빠가 사랑해' 같은 진심 어린 격려를 보내며 급식의 영양 밸런스를 칭찬해 주세요. 가슴 뭉클하고 든든하게 힘이 나는 한줄평을 작성해 주세요.`;
        break;
      default:
        systemInstruction = `${systemInstructionContext} 학교 급식 메뉴들의 매력을 분석하여 학생들에게 재치 있고 기분 좋은 응원을 건네는 유쾌한 한줄평을 자연스럽고 위트 있는 톤으로 한 줄 혹은 두 줄로 적어주세요.`;
        break;
    }

    const prompt = `학교: ${schoolCleanName}\n급식 종류: ${mealCleanName}\n오늘의 메뉴: ${dishesStr}\n\n위 메뉴에 대한 재미있고 위트 넘치는 맞춤형 리뷰 한줄평을 100자 내외로 유머러스하고 실감 나게 써줘. 마크다운 기호 없이, 친근한 대화체 문장 형태로 출력해 줘.`;

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
        config: {
          systemInstruction: systemInstruction,
          temperature: 0.85,
        },
      });

      const review = response.text?.trim() || "오늘 급식 정말 맛있어 보이네요! 다들 맛있게 드세요! 😋";
      return res.json({ review });
    } catch (error: any) {
      console.error("Gemini AI API 호출 오류:", error);
      return res.status(500).json({ error: "Gemini AI가 한줄평을 작성하는 도중 문제가 발생했습니다." });
    }
  });

  // Serve static files / Vite fallback
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
