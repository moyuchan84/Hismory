# 가족 가계도

비밀번호로 여는 정적 가계도 사이트입니다. 데이터는 `assets/data.enc.json`에 AES-256-GCM으로 암호화되어 있습니다.

## GitHub Pages 켜기
저장소 **Settings → Pages → Build and deployment → Deploy from a branch** 에서
배포할 브랜치와 `/ (root)` 를 선택하고 저장합니다.
주소: `https://moyuchan84.github.io/Hismory/`

## 공유
`https://moyuchan84.github.io/Hismory/#k=비밀번호` 링크를 보내면 입력 없이 열립니다.
이 링크는 비밀번호 자체이므로 가족에게만 보내세요.

## 내용 고치기 (Node 20+)
```sh
FAMILY_PW='비밀번호' node tools/crypt.mjs dec > family.json
# family.json 수정
FAMILY_PW='비밀번호' node tools/crypt.mjs enc < family.json
```
`family.json`(평문)은 커밋하지 마세요. `.gitignore`에 등록되어 있습니다.

## 로컬에서 보기
```sh
python3 -m http.server 8000
```

## 수정할 때
`assets/app.js`나 `style.css`를 바꾸면 `index.html`의 `?v=` 숫자를 올리세요. 브라우저가 예전 파일을 쓰는 것을 막습니다.
