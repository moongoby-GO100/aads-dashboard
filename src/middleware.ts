import { NextRequest, NextResponse } from "next/server";

const PUBLIC_PATHS = ["/login", "/signup", "/invite/accept", "/impersonate", "/e2e-auth.html", "/ext-auth.html", "/docs", "/braming/shared", "/unni-naengmyeon", "/gomyunghee-naengmyeon", "/brands", "/fonts", "/apps", "/static", "/screenshots", "/_next", "/favicon.ico", "/api", "/manifest.json", "/manifest-kakaobot.json", "/icon-", "/apple-touch-icon.png", "/sw.js", "/manifest.webmanifest"];

const KAKAOBOT_ALLOWED = ["/kakaobot", "/login", "/signup", "/api", "/_next", "/favicon.ico", "/manifest.json", "/manifest-kakaobot.json", "/icon-", "/apple-touch-icon.png", "/sw.js", "/manifest.webmanifest"];

const ASSETLINKS_PATH = "/.well-known/assetlinks.json";

const PUBLIC_REPORT_FILE = /^\/reports\/[^/]+\.(?:html|htm|pdf|txt|md|csv|json)$/;
const UNNI_RECIPE_PATH = "/unni-naengmyeon/recipes";
const FOOD_BIZ_RECIPE_URL = "https://fb.newtalk.kr/unni-naengmyeon/recipes";
const FOOD_BIZ_LOGIN_PATH = "/static/apps/yeoljeong-finance/index.html";

function foodBizLoginUrl(request: NextRequest) {
  const loginUrl = new URL(FOOD_BIZ_LOGIN_PATH, request.url);
  loginUrl.searchParams.set("redirect", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return loginUrl;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const isKakaobot = hostname === "kakaobot.newtalk.kr";
  const isFoodBiz = hostname === "fb.newtalk.kr";
  const isUnniDomain = hostname === "unni.newtalk.kr";
  const isGomyungheeDomain = hostname === "gomyunghee.newtalk.kr";

  // Backward compatibility for E2E URLs generated before the public asset
  // path was corrected. Preserve the token and redirect query parameters.
  if (pathname === "/static/e2e-auth.html") {
    const e2eAuthUrl = request.nextUrl.clone();
    e2eAuthUrl.pathname = "/e2e-auth.html";
    return NextResponse.rewrite(e2eAuthUrl);
  }

  // 언니냉면 전용 도메인은 공개 브랜드 경로만 제공하고 AADS 내부 화면은 노출하지 않는다.
  if (isUnniDomain) {
    if (pathname === "/") {
      return NextResponse.rewrite(new URL("/unni-naengmyeon", request.url));
    }

    if (pathname === UNNI_RECIPE_PATH || pathname.startsWith(`${UNNI_RECIPE_PATH}/`)) {
      return NextResponse.redirect(new URL(`${FOOD_BIZ_RECIPE_URL}${request.nextUrl.search}`));
    }

    const allowed = ["/unni-naengmyeon", "/brands", "/api/v1/unni-naengmyeon"]
      .some((prefix) => pathname.startsWith(prefix));
    if (!allowed) {
      return NextResponse.redirect(new URL("/", request.url));
    }

    return NextResponse.next();
  }

  if (isGomyungheeDomain) {
    if (pathname === "/") {
      return NextResponse.rewrite(new URL("/gomyunghee-naengmyeon", request.url));
    }

    const allowed = ["/gomyunghee-naengmyeon", "/brands", "/api/v1/unni-naengmyeon", "/reports"]
      .some((prefix) => pathname.startsWith(prefix));
    if (!allowed) {
      return NextResponse.redirect(new URL("/", request.url));
    }

    return NextResponse.next();
  }

  if (pathname === "/apps/yeoljeong-finance" || pathname === "/apps/yeoljeong-finance/") {
    return NextResponse.redirect(new URL("/apps/yeoljeong-finance/index.html", request.url));
  }

  if (isFoodBiz && pathname === "/login") {
    const loginUrl = new URL(FOOD_BIZ_LOGIN_PATH, request.url);
    const redirectPath = request.nextUrl.searchParams.get("redirect") || request.nextUrl.searchParams.get("next");
    if (redirectPath) {
      loginUrl.searchParams.set("redirect", redirectPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (isFoodBiz && pathname === "/") {
    return NextResponse.redirect(new URL("/apps/yeoljeong-finance/index.html", request.url));
  }

  // kakaobot.newtalk.kr 호스트: /kakaobot/* 만 허용
  if (isKakaobot) {
    // 루트 → /kakaobot 리다이렉트
    if (pathname === "/") {
      return NextResponse.redirect(new URL("/kakaobot", request.url));
    }

    // manifest.json → manifest-kakaobot.json 리라이트
    if (pathname === "/manifest.json") {
      return NextResponse.rewrite(new URL("/manifest-kakaobot.json", request.url));
    }

    // 허용 경로 체크
    const allowed = KAKAOBOT_ALLOWED.some((p) => pathname.startsWith(p));
    if (!allowed) {
      return NextResponse.redirect(new URL("/kakaobot", request.url));
    }
    // kakaobot 허용 경로는 인증 없이 통과
    return NextResponse.next();
  }

  if (pathname === UNNI_RECIPE_PATH || pathname.startsWith(`${UNNI_RECIPE_PATH}/`)) {
    const token = request.cookies.get("fb_access_token")?.value;
    if (!token) {
      return NextResponse.redirect(foodBizLoginUrl(request));
    }
    return NextResponse.next();
  }

  // 공개 경로는 인증 불필요
  if ((!isFoodBiz && pathname === ASSETLINKS_PATH) || PUBLIC_PATHS.some((p) => pathname.startsWith(p)) || PUBLIC_REPORT_FILE.test(pathname)) {
    return NextResponse.next();
  }

  // 인증 체크
  const token = request.cookies.get("aads_token")?.value;
  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!\\.well-known/assetlinks\\.json$|_next/static|_next/image|favicon\\.ico|manifest\\.json|manifest-kakaobot\\.json|icon-|apple-touch-icon|sw\\.js|manifest\\.webmanifest).*)",
    { source: "/.well-known/assetlinks.json", has: [{ type: "host", value: "(?:kakaobot|fb|unni|gomyunghee)\\.newtalk\\.kr" }] },
  ],
};
