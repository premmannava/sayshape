// The theme entry without fonts: VitePress's own variable Inter would be downloaded (and
// preloaded) on top of the static weights below, which are the ones that draw the text.
import DefaultTheme from "vitepress/theme-without-fonts";
import { useData, type Theme } from "vitepress";
import { nextTick, onMounted, watch } from "vue";
import { APPEARANCE_KEY } from "../appearance";
// All fonts are self-hosted, so no font is fetched from a third party. The engine draws with
// Instrument Sans and IBM Plex Mono (src/theme.ts); the site's text is Inter (also the Studio
// theme's face) and its display type is Fraunces. Inter comes in the weights the site uses,
// and an italic for emphasis in the docs, which is only downloaded where a page has some.
import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/400-italic.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/fraunces/500.css";
import "@fontsource/fraunces/600.css";
import "@fontsource/fraunces/500-italic.css";
import "@fontsource/fraunces/600-italic.css";
import "./style.css";
import SayShapeLive from "./components/SayShapeLive.vue";
import Landing from "./components/Landing.vue";
import Gallery from "./components/Gallery.vue";
import EngineDiagram from "./components/EngineDiagram.vue";
import Atlas from "./components/Atlas.vue";
import ElementPage from "./components/ElementPage.vue";
import Chat from "./components/Chat.vue";
import MarkdownPreview from "./components/MarkdownPreview.vue";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("SayShapeLive", SayShapeLive);
    app.component("Landing", Landing);
    app.component("Gallery", Gallery);
    app.component("EngineDiagram", EngineDiagram);
    app.component("Atlas", Atlas);
    app.component("ElementPage", ElementPage);
    app.component("Chat", Chat);
    app.component("MarkdownPreview", MarkdownPreview);
  },
  setup() {
    // The site opens light (config.ts). VitePress saves "auto" when someone picks what their system already
    // uses, which would lose a choice of dark, so the choice itself is saved instead.
    const { isDark } = useData();
    onMounted(() => watch(isDark, (dark) => nextTick(() => {
      try { localStorage.setItem(APPEARANCE_KEY, dark ? "dark" : "light"); } catch { /* storage is off: nothing to keep */ }
    })));
  },
} satisfies Theme;
