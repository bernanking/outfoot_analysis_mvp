import { createPinia } from "pinia";
import { createApp } from "vue";
import PrimeVue from "primevue/config";

import App from "./App.vue";
import { outfootTheme } from "./app/primevue";
import { installSessionRedirect, router } from "./router";
import "./styles/spectrum.css";
import "./styles/global.css";

const app = createApp(App);

app.use(createPinia());
app.use(router);
// 업무 API의 인증 실패·다른 탭 로그아웃으로 세션이 끝나면 직원 화면을 로그인 화면으로 돌립니다.
installSessionRedirect(router);
app.use(PrimeVue, {
  theme: {
    preset: outfootTheme,
    options: {
      darkModeSelector: ".outfoot-dark",
    },
  },
});

app.mount("#app");
