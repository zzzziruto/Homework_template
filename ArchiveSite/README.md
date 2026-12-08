# Dance × Dance Archive

`index.html`을 VS Code에서 열고 **Open with Live Server**를 선택합니다. 별도 설치나 빌드가 필요 없는 HTML/CSS/JS 사이트입니다. 기존 앱은 `../Dance×Dance/`에 있으며 이 아카이브와 별도로 실행됩니다.

메인 과제 모음 페이지의 왼쪽 `Documentation` 메뉴를 누르면 오른쪽 영역에 아카이브가 열립니다. 직접 접속 경로는 `https://zzzziruto.github.io/Homework_template/ArchiveSite/`입니다.

직접 서버를 실행한다면 이 폴더에서 `python3 -m http.server 8791`을 실행하고 `http://localhost:8791/`을 엽니다.

## 편집

- `index.html`: 프로필, 목차, 본문과 스크린샷 순서. 본문 출처와 교체 위치를 HTML 주석으로 표시했습니다.
- `style.css`: 패널 시작·끝은 `--panel-left`, `--panel-right`, 갤러리 크기와 간격은 `--gallery-height`, `--gallery-gap`으로 조정합니다. 데스크톱에서는 프로필·목차·QR이 스크롤 중 고정되고 갤러리 앞에서 멈춥니다. 900px 이하에서는 본문 위로 이동합니다.
- `sketch.js`: 영상의 첫 재생 버튼, 갤러리 버튼과 방향키 이동. 터치 스와이프는 브라우저의 기본 가로 스크롤을 사용합니다.

상단 문구는 `panel-tagline`에서 편집합니다. 본문은 시안의 24 / 39 크기·행간 비율, 자간 -37(`-.037em`), 양끝 정렬을 반영했습니다. 모바일에서는 단어가 잘리지 않도록 왼쪽 정렬과 단어 단위 줄바꿈을 사용합니다.

## 연결된 자료

- 로고 `assets/logo.svg`, 프로필 `assets/profile.png`
- 접속 QR코드 `assets/DanceTogether_QR.svg`: 목차 아래에 흰색 배경으로 표시합니다.
- 실제 73초 영상 `assets/video.mp4`, 영상 36초 장면에서 추출한 썸네일 `assets/video-poster.jpg`
- 제목 Impact, 본문 OnulDanjo, 목차 Helvetica Oblique: 제공된 폰트에서 준비한 `assets/fonts/` 파일. 한글 파일명 정규화 차이를 피하도록 영문 경로를 사용합니다. 원본 폰트도 보존했습니다.
- 상단 필기체 Pinyon Script: Google Fonts 공식 저장소에서 받은 `assets/fonts/quote.ttf`. 라이선스는 같은 폴더의 `PinyonScript-OFL.txt`에 포함했습니다. 외부 서버를 호출하지 않고 로컬에서 로드합니다.
- 스크린샷 11장: HEIC 8장은 원본을 보존하고 `assets/screenshots/web/`의 JPEG 변환본을 사용합니다. PNG 3장은 원본을 연결했습니다. 세로·가로 이미지 모두 비율을 유지합니다.

본문은 사용자가 제공한 원고를 그대로 반영했습니다. CONCEPT는 한 문단, Feedback n Develop은 네 문단이며 원문의 문장과 문단 구분을 유지했습니다. 본문은 `index.html`에서 각 섹션의 `.prose`를 편집하면 됩니다. 추가 연결이 필요한 이미지·영상은 없습니다.

## 검증

Chrome에서 320, 390, 768, 900, 1024, 1440, 1920, 2560px 너비의 가로 넘침, 제목 잘림, 폰트와 이미지 로드를 확인했습니다. 목차 네 곳 이동, 영상의 실제 프레임 재생과 일시정지, 갤러리 좌우 버튼·키보드·양 끝 이동을 확인했습니다. 모바일 에뮬레이션의 터치 입력으로 갤러리만 가로 이동하고 페이지의 가로 위치가 0으로 유지되는 것을 확인했습니다. 실제 휴대폰 검증은 포함하지 않습니다.
