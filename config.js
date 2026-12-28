/* 설정 파일 — 배포할 때 이 파일의 빈칸만 채웁니다. (설치_안내.md 참고) */
window.CFG = {
  /* Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹) → firebaseConfig */
  firebase: {
    apiKey: 'AIzaSyBKQ9LECMqz_A5J6ZnK-hU5m5HHDsH8n-k',
    authDomain: 'ocl-mutual-aid.firebaseapp.com',
    databaseURL: 'https://ocl-mutual-aid-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'ocl-mutual-aid',
    storageBucket: 'ocl-mutual-aid.firebasestorage.app',
    messagingSenderId: '323632824268',
    appId: '1:323632824268:web:e2786933eada19bb586769',
  },
  /* Firebase 콘솔 → 클라우드 메시징 → 웹 푸시 인증서(키 쌍) */
  vapidKey: 'BHHkuijlMTJDeExhJjrSnwc8Iba_x-1_aitPPLC1z9ekkFOS3vJxCkE3ukO3zcadYeZGslhKjCHFW9szslhjpaA',
  /* Apps Script 알림 서버 주소(https://script.google.com/macros/s/.../exec) */
  pushUrl: 'https://script.google.com/macros/s/AKfycbz2cTGmfMKCnd_pYu3S_OB5lDTEHCv6886BeYrgNwskIbvneormsx1qmYRpwooZ96G3/exec',

  /* 로그인용 내부 주소. database.rules.json 과 같아야 하므로 바꾸지 마세요. */
  domain: 'ocl789.app',

  sites: {
    7: { name: '7단지', full: '시티오씨엘7단지' },
    8: { name: '8단지', full: '시티오씨엘8단지' },
    9: { name: '9단지', full: '시티오씨엘9단지' },
    I: { name: '용현학익1블럭부지조성공사', full: '용현학익1블럭부지조성공사' },
    /* photo: 항공 위치도에 없는 현장. 그 현장이 올린 전경사진 위에 위치를 표시 */
    S: { name: '송도역세권구역도시개발사업부지조성공사', full: '송도역세권구역도시개발사업부지조성공사', photo: true },
    /* 현장이 아니라 본사 담당자(보기 전용)의 소속. order 에는 넣지 않음 */
    H: { name: '본사', full: '본사' },
  },
  order: ['7', '8', '9', 'I', 'S'],
  cats: ['안전용품', '비상대응', '소방', '응급·보건', '기타'],
  approver: '9단지 보건관리자 이한길 매니저',
};
