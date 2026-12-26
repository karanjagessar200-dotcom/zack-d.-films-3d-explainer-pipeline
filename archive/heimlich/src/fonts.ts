import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const FONT_FAMILY = "Inter";

// loadFont() holds the render (delayRender) until the faces are ready.
loadFont({ family: FONT_FAMILY, url: staticFile("fonts/Inter-Black.otf"), weight: "900" });
loadFont({ family: FONT_FAMILY, url: staticFile("fonts/Inter-ExtraBold.otf"), weight: "800" });
