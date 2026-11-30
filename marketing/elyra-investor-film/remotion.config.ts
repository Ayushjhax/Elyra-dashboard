import { Config } from "@remotion/cli/config";

/* 1920 × 1080 (and 1080 × 1920) at 60 fps, rendered silent; scripts/render.sh
   muxes AAC from the 24-bit WAV master so the audio never passes through a
   resampler. Concurrency 4 and no webpack cache: the 13-inch machine's disk
   and memory set those limits (see the other films in marketing/). */
Config.setEntryPoint("src/index.ts");
Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(95);
Config.setCodec("h264");
Config.setCrf(14);
Config.setPixelFormat("yuv420p");
Config.setColorSpace("bt709");
Config.setConcurrency(4);
Config.setChromiumOpenGlRenderer("angle");
if (process.env.REMOTION_BROWSER) Config.setBrowserExecutable(process.env.REMOTION_BROWSER);
Config.setCachingEnabled(false);
