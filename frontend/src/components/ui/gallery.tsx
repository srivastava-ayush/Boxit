"use client";

import {
  motion,
  useScroll,
  useTransform,
  useSpring,
  useReducedMotion,
  type MotionValue,
} from "framer-motion";
import { useRef } from "react";

import effect_img_1 from "../../../public/effect_1.jpeg";
import effect_img_2 from "../../../public/effect_5.jpeg";
import effect_img_3 from "../../../public/effect_3.jpeg";
import effect_img_4 from "../../../public/effect_4.jpeg";
import effect_img_5 from "../../../public/effect_2.jpeg";
import effect_img_6 from "../../../public/effect_6.jpeg";
import effect_img_7 from "../../../public/effect_7.jpeg";
import effect_img_8 from "../../../public/effect_8.jpeg";
import paperTex from "../../../public/paper-texture.webp";

function ScrollReveal({
  children,
  progress,
  start,
  end,
  exit,
}: {
  children: string;
  progress: MotionValue<number>;
  start: number;
  end: number;
  exit?: [number, number];
}) {
  const clipPath = useTransform(
    progress,
    exit ? [start, end, exit[0], exit[1]] : [start, end],
    exit
      ? ["inset(0 100% 0 0)", "inset(0 0% 0 0)", "inset(0 0% 0 0)", "inset(0 0% 0 100%)"]
      : ["inset(0 100% 0 0)", "inset(0 0% 0 0)"]
  );

  return (
    <motion.span style={{ clipPath }} className="inline-block">
      {children}
    </motion.span>
  );
}

interface Picture {
  src: string;
  offset: number;
  direction: "left" | "right" | "up";
  classes: string;
}

function GalleryPicture({
  picture,
  index,
  baseScale,
  baseX,
  scrollYProgress,
}: {
  picture: Picture;
  index: number;
  baseScale: MotionValue<number>;
  baseX: MotionValue<number>;
  scrollYProgress: MotionValue<number>;
}) {
  const { src, offset, direction, classes } = picture;

  const localScale = useTransform(baseScale, (v) => 1 + (v - 1) * (1 + offset));
  const localX = useTransform(baseX, (v) =>
    direction === "left"
      ? v * (1 + offset * 1.5)
      : direction === "right"
      ? -v * (1 + offset * 1.5)
      : 0
  );
  const localY = useTransform(
    scrollYProgress,
    [0, 1],
    [0, direction === "up" ? -150 : 0]
  );

  return (
    <motion.div
      style={{
        scale: localScale,
        x: localX,
        y: localY,
        zIndex: 10 - index,
      }}
      className="absolute inset-0 flex items-center justify-center"
    >
      <div className={`relative ${classes}`}>
        <img
          src={src}
          className="object-cover w-full h-full rounded-3xl shadow-2xl"
        />
      </div>
    </motion.div>
  );
}

function GallerySection() {
  const galleryRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  /* -------------------------------------------------------
     1. SCROLL
  ------------------------------------------------------- */
  const { scrollYProgress } = useScroll({
    target: galleryRef,
    offset: ["start end", "end start"],
  });

  const textScroll = useSpring(scrollYProgress, {
    stiffness: 65,
    damping: 28,
    mass: 0.9,
  });

  /* -------------------------------------------------------
     3. SCENE SCALE (ORIGINAL)
  ------------------------------------------------------- */
  const scale = useTransform(scrollYProgress, [0, 0.2], [0.9, 1]);

  /* -------------------------------------------------------
     6. ORIGINAL IMAGE ANIMATION (UNCHANGED)
  ------------------------------------------------------- */
  const baseScale = useTransform(scrollYProgress, [0, 1], [1, 2]);
  const baseX = useTransform(scrollYProgress, [0, 1], [0, -100]);

  const pictures: Picture[] = [
    {
      src: effect_img_1,
      offset: 0.6,
      direction: "left",
      classes:
        "w-[50vw] md:w-[25vw] h-[40vh] top-[1vh] md:top-[-1vh] left-[6vh] md:left-[4vw]",
    },
    {
      src: effect_img_2,
      offset: 0.1,
      direction: "right",
      classes:
        "top-[-30vh] md:top-[-22vh] right-[-12vw] md:right-[-20vw] w-[39vw] md:w-[12vw] h-[30vh]",
    },
    {
      src: effect_img_3,
      offset: 0.2,
      direction: "left",
      classes:
        "top-[-30vh] md:top-[-18vh] left-[-18vw] md:left-[-23vw] w-[25vw] md:w-[15vw] h-[30vh]",
    },
    {
      src: effect_img_4,
      offset: 0.3,
      direction: "right",
      classes:
        "left-[27.5vw] w-[20vw] h-[25vh] md:left-[38vw] top-[-4.5vh] md:top-[22vh]",
    },
    {
      src: effect_img_5,
      offset: 0.4,
      direction: "up",
      classes:
        "top-[32vh] left-[2vw] w-[25vw] md:w-[18vw] h-[25vh] md:left-[37vw] md:top-[-16vh]",
    },
    {
      src: effect_img_6,
      offset: 0.5,
      direction: "left",
      classes:
        "top-[27.5vh] left-[-30vw] w-[25vw] md:w-[12vw] h-[39vh] md:top-[22vh] md:left-[-16vw]",
    },
    {
      src: effect_img_7,
      offset: 0.6,
      direction: "right",
      classes:
        "top-[22.5vh] left-[30vw] md:w-[15vw] w-[25vw] h-[35vh] md:top-[17vh] md:left-[15vw]",
    },
    {
      src: effect_img_8,
      offset: 0.7,
      direction: "up",
      classes:
        "top-[0vh] left-[-26vw] md:left-[-35vw] md:top-[17vh] w-[15vw] h-[30vh] md:h-[60vh]",
    },
  ];

  /* -------------------------------------------------------
     7. RENDER
  ------------------------------------------------------- */
  return (
    <motion.div
      ref={galleryRef}
      style={{ scale }}
      className="relative h-[400vh] w-full"
    >
      <motion.div className="sticky -top-12 h-[calc(100vh+48px)] overflow-hidden bg-[#d4d3d3] rounded-t-[3rem] flex items-center justify-center">

        <img
          src={paperTex}
          className="absolute inset-0 w-full h-full object-cover opacity-50 mix-blend-overlay pointer-events-none"
        />

        {/* TEXT */}
        <div className="absolute inset-0 flex items-center justify-center z-[99] overflow-hidden">
          {!reducedMotion && (
            <h2 aria-label="TO BE THE" className="absolute flex gap-2 md:gap-6 russo font-extrabold text-[clamp(2.3rem,8vw,5rem)] text-white mix-blend-difference whitespace-nowrap">
              {["TO", "BE", "THE"].map((word, index) => (
                <ScrollReveal
                  key={word}
                  progress={textScroll}
                  start={0.13 + index * 0.04}
                  end={0.24 + index * 0.04}
                  exit={[0.47 + index * 0.025, 0.56 + index * 0.025]}
                >
                  {word}
                </ScrollReveal>
              ))}
            </h2>
          )}

          <h2 aria-label="GREATEST" className="font-extrabold text-[clamp(3rem,9vw,8rem)] text-red-600 whitespace-nowrap">
            {reducedMotion ? "GREATEST" : "GREATEST".split("").map((letter, index) => (
              <ScrollReveal
                key={index}
                progress={textScroll}
                start={0.59 + index * 0.018}
                end={0.68 + index * 0.018}
              >
                {letter}
              </ScrollReveal>
            ))}
          </h2>
        </div>

        {/* IMAGES (ORIGINAL BEHAVIOR) */}
        {pictures.map((picture, index) => (
          <GalleryPicture
            key={index}
            picture={picture}
            index={index}
            baseScale={baseScale}
            baseX={baseX}
            scrollYProgress={scrollYProgress}
          />
        ))}
      </motion.div>
    </motion.div>
  );
}

export default GallerySection;
