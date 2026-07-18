export interface School {
  atptOfcdcScCode: string; // 시도교육청코드
  atptOfcdcScNm: string;   // 시도교육청명
  sdSchulCode: string;     // 표준학교코드
  schulNm: string;         // 학교명
  orgAddr: string;         // 학교주소
  schulKndScNm: string;   // 학교구분 (초등학교, 중학교, 고등학교)
}

export interface MealItem {
  mealCode: string;        // "1": 조식, "2": 중식, "3": 석식
  mealName: string;        // "조식", "중식", "석식"
  date: string;            // YYYYMMDD
  dishes: string[];        // 깔끔하게 파싱된 요리명 목록
  rawDishes: string;       // 나이스 API가 주는 원본 요리명 문자열 (HTML 태그 및 알레르기 번호 포함)
  calories: string;        // 칼로리 (예: "854.3 Kcal")
  nutrition: string[];     // 파싱된 영양성분 정보
  origins: string[];       // 파싱된 원산지 정보
}

export type ReviewPersona = 'chef' | 'teen' | 'critic' | 'mom';

export interface PersonaDetail {
  id: ReviewPersona;
  name: string;
  emoji: string;
  role: string;
  description: string;
}

export const PERSONAS: PersonaDetail[] = [
  {
    id: 'chef',
    name: '백종원 스타일',
    emoji: '🍳',
    role: '구수한 급식 대가',
    description: '구수하고 친근한 말투로 음식의 매력과 환상적인 꿀조합을 알려줍니다.'
  },
  {
    id: 'teen',
    name: '급식체 스타일',
    emoji: '⚡',
    role: 'MZ 세대 핵인싸',
    description: '초성체와 급식체, 최신 유행어를 듬뿍 섞어 급식 메뉴에 극찬을 보냅니다.'
  },
  {
    id: 'critic',
    name: '미슐랭 가이드 스타일',
    emoji: '⭐',
    role: '고품격 미식 평론가',
    description: '마치 3성급 파인다이닝을 평가하듯 고상하고 화려한 어휘로 급식을 심층 분석합니다.'
  },
  {
    id: 'mom',
    name: '따뜻한 부모님 스타일',
    emoji: '❤️',
    role: '따뜻하고 든든한 응원군',
    description: '끼니를 걱정하는 엄마/아빠처럼 따뜻한 격려와 사랑, 건강 가득한 조언을 전합니다.'
  }
];

export interface GeminiReviewRequest {
  schoolName: string;
  mealName: string;
  dishes: string[];
  persona: ReviewPersona;
}

export interface GeminiReviewResponse {
  review: string;
}
