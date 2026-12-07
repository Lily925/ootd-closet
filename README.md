# 오늘 뭐 입지? — AI 옷장 코디네이터

내 옷장에 등록한 옷 중에서, 지금 내 위치의 날씨에 맞는 오늘의 코디를 추천해 주는 웹 앱입니다.
AI(Google Gemini)가 옷 조합을 고르고 그 이유를 설명해 주며, AI가 실패하거나 응답이 늦으면 규칙 기반 추천으로 자동 전환됩니다.

- **배포 주소:** https://lily925.github.io/ootd-closet/
- 서울과학기술대학교 2026년 2학기 웹 프로그래밍 개인 프로젝트 (컴퓨터공학과 비지야 벌얼사랑)

> 배포된 API 서버는 Render 무료 플랜이라 한동안 접속이 없으면 잠들어 있어요. 첫 접속 때 날씨가 늦게 뜨면 30초~1분 뒤 ‘다시 시도’를 눌러 주세요.

## 주요 기능

| 페이지 | 기능 |
| --- | --- |
| 홈 (`index.html`) | 서비스 소개, 현재 위치(또는 선택한 도시)의 날씨 미리보기, ‘오늘의 코디 보기’ 버튼 |
| 오늘의 코디 (`main.html`) | 오늘 날씨 + 상의·하의(또는 원피스)·아우터·신발 추천 카드와 추천 이유, ‘다른 코디 보기’, ‘오늘 이 코디 입음’ 기록 |
| 옷장 (`closet.html`) | 등록한 옷을 카드로 보기, 종류·색상·두께 필터와 검색, 수정·삭제, JSON 파일로 내보내기·불러오기 |
| 옷 추가 (`add.html`) | 사진, 이름, 종류, 색상, 두께, 태그를 입력해 옷 등록 (사진은 자동으로 축소·압축) |
| 기록 (`history.html`) | 날짜별로 입은 코디 기록, 기록 삭제. 최근 3일 안에 입은 옷은 추천에서 덜 나옴 |

그 밖의 특징:

- **AI 추천 + 규칙 기반 대체:** AI가 고른 옷 id가 실제 옷장에 있는지 서버와 브라우저에서 모두 확인합니다. AI가 오류를 내거나 8초 안에 답하지 않으면 체감 온도 규칙(`js/rules.js`)으로 추천합니다.
- **비 오는 날:** 태그에 ‘비’, ‘방수’, ‘레인’ 등이 있는 신발과 아우터를 먼저 고릅니다.
- **옷이 부족할 때:** 옷장에 없는 종류를 알려 주고 날씨에 맞는 일반적인 조언을 보여 줍니다.
- **위치:** Geolocation으로 현재 위치를 쓰고, 권한이 없거나 실패하면 서울 날씨를 보여 주며 도시를 직접 고를 수 있습니다.
- **개인정보:** 옷과 사진, 기록은 모두 이 브라우저의 IndexedDB에만 저장됩니다. AI에는 사진 없이 옷의 이름·종류·색상·두께·태그만 보냅니다.
- **API 키 보호:** OpenWeatherMap과 Gemini 키는 서버의 `server/.env`에만 있고, 브라우저는 서버를 통해서만 외부 API를 호출합니다.

## 기술 스택

- **프론트엔드:** HTML5, CSS3 (Flexbox, Grid, 미디어 쿼리, 모바일 우선, CSS 변수), JavaScript ES6 (DOM, `fetch`/`async`·`await`) — 프레임워크와 빌드 도구 없이 순수 HTML/CSS/JS
- **Web API:** Geolocation, FileReader, Canvas(사진 축소), IndexedDB, localStorage, `<dialog>`, `<template>`
- **서버:** Node.js 18 이상 + Express 5 (OpenWeatherMap·Gemini 프록시, CORS, IP별 요청 제한)
- **외부 API:** OpenWeatherMap (현재 날씨·예보), Google Gemini (코디 추천)
- **배포:** 프론트엔드는 GitHub Pages, 서버는 Render

## 폴더 구조

```
ootd-closet/
├── index.html            # 시작 화면: 소개 + 날씨 미리보기
├── main.html             # 오늘의 코디
├── closet.html           # 옷장 (목록, 필터, 검색, 수정, 삭제, 백업)
├── add.html              # 옷 추가
├── history.html          # 입은 기록
├── css/
│   └── common.css        # 모든 페이지가 함께 쓰는 스타일
├── js/
│   ├── config.js         # API 서버 주소 (로컬 / Render)
│   ├── nav.js            # 모든 페이지의 상단 메뉴
│   ├── weather.js        # 날씨 카드, 위치 확인, 도시 선택
│   ├── db.js             # IndexedDB (옷장 ClothesDB, 기록 HistoryDB)
│   ├── clothes-options.js# 종류·색상·두께 선택지
│   ├── clothes-form.js   # 옷 입력 폼 (추가·수정 공용), 사진 압축
│   ├── add.js            # 옷 추가 페이지
│   ├── closet.js         # 옷장 페이지
│   ├── backup.js         # 옷장 내보내기·불러오기
│   ├── rules.js          # 규칙 기반 코디 추천
│   ├── recommend.js      # AI 추천 요청 (POST /api/recommend)
│   ├── outfit.js         # 오늘의 코디 화면
│   └── history.js        # 기록 페이지
└── server/
    ├── server.js         # Express 서버: /api/weather, /api/recommend
    ├── package.json
    └── .env.example      # 환경 변수 예시 (실제 키는 .env에, Git에는 올리지 않음)
```

## 로컬에서 실행하기

1. [Node.js](https://nodejs.org/) 18 이상을 설치합니다.
2. 저장소를 내려받고 서버 폴더로 이동해 패키지를 설치합니다.
   ```bash
   git clone https://github.com/Lily925/ootd-closet.git
   cd ootd-closet/server
   npm install
   ```
3. `server/.env.example`을 복사해 `server/.env`를 만들고 API 키를 넣습니다.
   ```bash
   cp .env.example .env
   ```
   ```
   OPENWEATHER_API_KEY=발급받은_OpenWeatherMap_키
   GEMINI_API_KEY=발급받은_Gemini_키
   ```
   - OpenWeatherMap 키: https://openweathermap.org/api (새 키는 활성화까지 몇 시간 걸릴 수 있어요)
   - Gemini 키: https://aistudio.google.com/
   - Gemini 키가 없어도 앱은 동작하고, 규칙 기반 ‘기본 추천’만 나옵니다.
4. 서버를 실행합니다.
   ```bash
   npm start        # 또는 코드 수정 시 자동 재시작: npm run dev
   ```
5. 브라우저에서 **http://localhost:3000** 에 접속합니다. 서버가 페이지와 API를 함께 제공합니다.

## API

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/weather?lat=..&lon=..` 또는 `?city=Seoul,KR` | 현재 기온, 체감 온도, 날씨 설명, 강수량·강수 확률, 바람 |
| POST | `/api/recommend` | 날씨와 옷 목록(사진 제외)을 받아 AI가 고른 `top`, `bottom`, `outer`, `shoes` id와 한국어 `reason`을 반환 (IP당 10분에 20회) |
