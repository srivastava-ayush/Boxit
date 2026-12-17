"use client";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useLocation } from "react-router";
import { motion } from "framer-motion";
import * as poseDetection from "@tensorflow-models/pose-detection";
import "@tensorflow/tfjs-backend-webgl";
import * as tf from "@tensorflow/tfjs";
import { completeWorkout, type PunchBreakdown, type WorkoutScoring } from "../../services/workout";
import { useAuthStore } from "../../stores/authStore";
import ComboTray from "../ui/comboTray";
import TrainHud from "../ui/TrainHud";
import TrainControls from "../ui/TrainControls";
import punchTypes from "../../data/punchTypes";
import punchAudioMap from "../../data/punchAudio";
import parseCombo from "../../utils/parseCombo";
import type { PunchCategory, PunchSide } from "../../utils/punchClassifier";
import { PunchTracker } from "../../utils/punchTracker";
import {
  MAX_TRACE_FRAMES,
  appendFeatureFrame,
  buildTrainingDataset,
  createTrainingSample,
  keypointsToFeatureFrame,
  keypointsToTraceFrame,
  serializeTrainingDataset,
  type TrainingSample,
  type TrainingTraceEvent,
  type TrainingTraceFrame,
} from "../../utils/trainingRecorder";

// Constants
const DETECTION_INTERVAL = 50;
const KEYPOINT_CONFIDENCE_THRESHOLD = 0.3;
// Fast punches often have low MoveNet wrist confidence due to motion blur.
const WRIST_CONFIDENCE_THRESHOLD = 0.2;
const COUNTDOWN_DURATION = 3;
const MIN_PLAYBACK_RATE = 0.5;
const MAX_PLAYBACK_RATE = 2.0;
const BASE_INTERVAL = 1000;

// Types
interface TrainingState {
  index: number;
  remainingReps: number;
  isActive: boolean;
}

// Skeleton connections for pose visualization
const SKELETON_CONNECTIONS = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4], // Face
  [5, 6], // Shoulders
  [5, 7],
  [7, 9], // Left arm
  [6, 8],
  [8, 10], // Right arm
  [5, 11],
  [6, 12], // Torso
  [11, 12], // Hips
  [11, 13],
  [13, 15], // Left leg
  [12, 14],
  [14, 16], // Right leg
];

export default function Train() {
  const location = useLocation();
  const comboString =
    new URLSearchParams(location.search).get("combo") || "1-2";
  // Memoize so callbacks depending on the combo don't change every render.
  const combo = useMemo(() => parseCombo(comboString), [comboString]);

  // Training state
  const [isTraining, setIsTraining] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [intervalTime, setIntervalTime] = useState(1000);
  const [reps, setReps] = useState(5);
  const [repsLeft, setRepsLeft] = useState(reps);
  const [currentPunch, setCurrentPunch] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [showSettings, setShowSettings] = useState(true);
  const [punchCount, setPunchCount] = useState(0);
  const [reward, setReward] = useState<{
    xpGained: number;
    levelGained: number;
    isNewLevel: boolean;
    scoring?: WorkoutScoring;
  } | null>(null);
  const [recordSession, setRecordSession] = useState(false);
  const [recordedCount, setRecordedCount] = useState(0);
  const [hasTraceData, setHasTraceData] = useState(false);

  // Loading states
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isAudioLoaded, setIsAudioLoaded] = useState(false);
  const [modelLoadError, setModelLoadError] = useState("");
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const mainContainerRef = useRef<HTMLDivElement>(null);
  const hudContainerRef = useRef<HTMLDivElement>(null);

  // Refs
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);
  const sequenceStartedRef = useRef(false);
  const trainingStateRef = useRef<TrainingState>({
    index: 0,
    remainingReps: reps,
    isActive: false,
  });
  const audioContextRef = useRef<AudioContext | null>(null);
  const detectorRef = useRef<poseDetection.PoseDetector | null>(null);
  const punchTrackerRef = useRef(new PunchTracker());
  const punchCountRef = useRef(0);
  const punchBreakdownRef = useRef<PunchBreakdown>({});
  const trainingStartedAtRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationIdRef = useRef<number | null>(null);
  const lastDetectionTimeRef = useRef(0);

  // Opt-in training-data capture refs (pose coordinates only)
  const recordSessionRef = useRef(false);
  const recordedSamplesRef = useRef<TrainingSample[]>([]);
  const keypointBufferRef = useRef<number[][]>([]);
  const currentPunchRef = useRef("");
  const cueSerialRef = useRef(0);
  const lastRecordedCueRef = useRef(0);
  const isPausedRef = useRef(false);
  const traceFramesRef = useRef<TrainingTraceFrame[]>([]);
  const traceEventsRef = useRef<TrainingTraceEvent[]>([]);
  const traceStartedAtRef = useRef<number | null>(null);

  const isFullyLoaded = isModelLoaded && isAudioLoaded;

  useEffect(() => {
    recordSessionRef.current = recordSession;
  }, [recordSession]);

  // Initialize TensorFlow and pose detector
  useEffect(() => {
    let isMounted = true;

    const initDetector = async () => {
      try {
        console.log("Initializing TensorFlow...");
        await tf.ready();
        await tf.setBackend("webgl");
        console.log("TensorFlow backend:", tf.getBackend());

        console.log("Loading MoveNet model...");
        const detector = await poseDetection.createDetector(
          poseDetection.SupportedModels.MoveNet,
          { modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING },
        );

        if (isMounted) {
          detectorRef.current = detector;
          setIsModelLoaded(true);
          console.log("MoveNet model loaded successfully");
        }
      } catch (error) {
        console.error("Error initializing pose detector:", error);
        if (isMounted) {
          setModelLoadError(
            "Failed to load pose detection model. Please refresh the page.",
          );
        }
      }
    };

    initDetector();

    return () => {
      isMounted = false;
    };
  }, []);

  // Preload audio files
  useEffect(() => {
    let isMounted = true;

    const loadAudio = async () => {
      try {
        console.log("Loading audio files...");
        const audioPromises = Object.values(punchAudioMap).map((audio) => {
          return new Promise((resolve) => {
            audio.load();
            audio.addEventListener("canplaythrough", resolve, { once: true });
          });
        });

        await Promise.all(audioPromises);
        if (isMounted) {
          setIsAudioLoaded(true);
          console.log("Audio files loaded successfully");
        }
      } catch (error) {
        console.error("Error loading audio:", error);
        if (isMounted) {
          setIsAudioLoaded(true); // Continue even if audio fails
        }
      }
    };

    loadAudio();

    return () => {
      isMounted = false;
    };
  }, []);

  // Initialize audio context
  const initAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      const AudioContextCtor =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;

      if (AudioContextCtor) {
        audioContextRef.current = new AudioContextCtor();
      }
    }
  }, []);

  // Play beep sound
  const playBeep = useCallback((frequency = 440, duration = 150) => {
    if (!audioContextRef.current) return;

    try {
      const oscillator = audioContextRef.current.createOscillator();
      const gainNode = audioContextRef.current.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContextRef.current.destination);

      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gainNode.gain.value = 0.5;

      oscillator.start();
      setTimeout(() => oscillator.stop(), duration);
    } catch (error) {
      console.error("Error playing beep:", error);
    }
  }, []);

  // Calculate playback rate based on interval time
  const getPlaybackRate = useCallback(() => {
    const rate = BASE_INTERVAL / intervalTime;
    return Math.min(Math.max(rate, MIN_PLAYBACK_RATE), MAX_PLAYBACK_RATE);
  }, [intervalTime]);

  // Play punch sound
  const playPunchSound = useCallback(
    (punchId: string) => {
      const audio = punchAudioMap[punchId];
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
        audio.playbackRate = getPlaybackRate();
        audio.play().catch((e) => console.error("Failed to play sound:", e));
      }
    },
    [getPlaybackRate],
  );

  // Draw skeleton on canvas
  const drawSkeleton = useCallback(
    (keypoints: poseDetection.Keypoint[], ctx: CanvasRenderingContext2D) => {
      ctx.strokeStyle = "#FF4B33";
      ctx.lineWidth = 3;

      SKELETON_CONNECTIONS.forEach(([i, j]) => {
        const kp1 = keypoints[i];
        const kp2 = keypoints[j];

        if (
          kp1?.score &&
          kp2?.score &&
          kp1.score > KEYPOINT_CONFIDENCE_THRESHOLD &&
          kp2.score > KEYPOINT_CONFIDENCE_THRESHOLD
        ) {
          ctx.beginPath();
          ctx.moveTo(kp1.x, kp1.y);
          ctx.lineTo(kp2.x, kp2.y);
          ctx.stroke();
        }
      });

      // Draw keypoints
      keypoints.forEach((keypoint) => {
        if (keypoint.score && keypoint.score > KEYPOINT_CONFIDENCE_THRESHOLD) {
          ctx.beginPath();
          ctx.arc(keypoint.x, keypoint.y, 6, 0, 2 * Math.PI);
          ctx.fillStyle = "#B21500";
          ctx.fill();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      });
    },
    [],
  );

  // Detect punches from wrist movement and classify them by arm geometry.
  // Counting is handled by PunchTracker (body-relative speed, direction,
  // guard baseline and per-hand re-arm) to avoid double counts and jitter.
  const detectPunch = useCallback(
    (
      keypoints: poseDetection.Keypoint[],
      wrist: poseDetection.Keypoint,
      side: PunchSide,
    ) => {
      if (!wrist?.score || wrist.score <= WRIST_CONFIDENCE_THRESHOLD) return;
      if (
        !sequenceStartedRef.current ||
        isPausedRef.current ||
        !trainingStateRef.current.isActive
      ) {
        return;
      }

      const punch = punchTrackerRef.current.update({
        keypoints,
        side,
        wrist: { x: wrist.x, y: wrist.y },
        timestamp: Date.now(),
      });

      if (!punch) return;

      setPunchCount((c) => c + 1);
      punchCountRef.current += 1;

      const category: PunchCategory = punch.category;
      punchBreakdownRef.current = {
        ...punchBreakdownRef.current,
        [category]: (punchBreakdownRef.current[category] ?? 0) + 1,
      };

      // Opt-in calibration trace: record each punch the tracker counted.
      if (recordSessionRef.current && traceStartedAtRef.current !== null) {
        traceEventsRef.current.push({
          t: Date.now() - traceStartedAtRef.current,
          cue: currentPunchRef.current,
          side,
          id: punch.id,
          category: punch.category,
        });
      }

      // Opt-in dataset capture: one labeled 30-frame pose window per cue.
      if (
        recordSessionRef.current &&
        trainingStateRef.current.isActive &&
        !isPausedRef.current &&
        sequenceStartedRef.current &&
        lastRecordedCueRef.current !== cueSerialRef.current
      ) {
        const sample = createTrainingSample(
          currentPunchRef.current,
          keypointBufferRef.current,
        );
        if (sample) {
          recordedSamplesRef.current.push(sample);
          lastRecordedCueRef.current = cueSerialRef.current;
          setRecordedCount(recordedSamplesRef.current.length);
        }
      }
    },
    [],
  );

  // Pose detection loop
  const detect = useCallback(async () => {
    if (
      !cameraEnabled ||
      !isModelLoaded ||
      !detectorRef.current ||
      !videoRef.current ||
      !canvasRef.current ||
      videoRef.current.readyState !== 4
    ) {
      if (cameraEnabled && isModelLoaded) {
        animationIdRef.current = requestAnimationFrame(detect);
      }
      return;
    }

    const now = Date.now();
    if (now - lastDetectionTimeRef.current < DETECTION_INTERVAL) {
      animationIdRef.current = requestAnimationFrame(detect);
      return;
    }
    lastDetectionTimeRef.current = now;

    try {
      const poses = await detectorRef.current.estimatePoses(videoRef.current);
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const ctx = canvas.getContext("2d");

      if (!ctx) return;

      // Update canvas size if needed
      if (
        canvas.width !== video.videoWidth ||
        canvas.height !== video.videoHeight
      ) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }

      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (poses.length > 0) {
        const keypoints = poses[0].keypoints;

        if (
          recordSessionRef.current &&
          trainingStateRef.current.isActive &&
          !isPausedRef.current &&
          sequenceStartedRef.current
        ) {
          const featureFrame = keypointsToFeatureFrame(
            keypoints,
            video.videoWidth,
            video.videoHeight,
            KEYPOINT_CONFIDENCE_THRESHOLD,
          );
          keypointBufferRef.current = appendFeatureFrame(
            keypointBufferRef.current,
            featureFrame,
          );

          if (traceFramesRef.current.length < MAX_TRACE_FRAMES) {
            if (traceFramesRef.current.length === 0) {
              setHasTraceData(true);
            }
            traceFramesRef.current.push({
              t: traceStartedAtRef.current !== null
                ? Date.now() - traceStartedAtRef.current
                : 0,
              cue: currentPunchRef.current,
              keypoints: keypointsToTraceFrame(
                keypoints,
                video.videoWidth,
                video.videoHeight,
              ),
            });
          }
        }

        // Draw skeleton and keypoints
        drawSkeleton(keypoints, ctx);

        // Detect punches
        const leftWrist = keypoints.find((k) => k.name === "left_wrist");
        const rightWrist = keypoints.find((k) => k.name === "right_wrist");

        if (leftWrist) detectPunch(keypoints, leftWrist, "left");
        if (rightWrist) detectPunch(keypoints, rightWrist, "right");
      }
    } catch (error) {
      console.error("Pose detection error:", error);
    }

    animationIdRef.current = requestAnimationFrame(detect);
  }, [cameraEnabled, isModelLoaded, drawSkeleton, detectPunch]);

  // Start/stop pose detection based on training state
  useEffect(() => {
    if (cameraEnabled && isModelLoaded) {
      detect();
    }

    return () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
        animationIdRef.current = null;
      }
    };
  }, [cameraEnabled, isModelLoaded, detect]);

  // Handle webcam
  useEffect(() => {
    const handleCamera = async () => {
      if (cameraEnabled && !isModelLoaded) {
        console.log("Model not loaded yet, waiting...");
        return;
      }

      if (cameraEnabled && isModelLoaded) {
        try {
          // Stop existing stream
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
          }

          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480, facingMode: "user" },
          });
          streamRef.current = stream;

          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
          }
        } catch (err) {
          console.error("Error accessing webcam:", err);
          setCameraEnabled(false);
          alert("Could not access camera. Please check permissions.");
        }
      } else if (!cameraEnabled) {
        // Stop stream
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }

        // Clear canvas
        if (canvasRef.current) {
          const ctx = canvasRef.current.getContext("2d");
          ctx?.clearRect(
            0,
            0,
            canvasRef.current.width,
            canvasRef.current.height,
          );
        }

        // Reset detection state
        punchTrackerRef.current.reset();
        keypointBufferRef.current = [];
      }
    };

    handleCamera();
  }, [cameraEnabled, isModelLoaded]);

  // Toggle camera
  const toggleCamera = useCallback(() => {
    if (!isModelLoaded) {
      alert("Please wait for the pose detection model to load first.");
      return;
    }
    setCameraEnabled((prev) => !prev);
  }, [isModelLoaded]);

  // Process next punch in sequence
  const nextPunch = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    const { index, remainingReps, isActive } = trainingStateRef.current;

    if (!isActive || isPausedRef.current || remainingReps <= 0) {
      if (remainingReps <= 0) {
        setIsTraining(false);
        trainingStateRef.current.isActive = false;
        setCurrentPunch("Workout Complete!");
        currentPunchRef.current = "";
      }
      return;
    }

    const punch = combo[index];
    setCurrentPunch(punch);
    currentPunchRef.current = punch;
    cueSerialRef.current += 1;
    setCurrentIndex(index);
    playPunchSound(punch);

    timeoutRef.current = setTimeout(() => {
      const nextIndex = (index + 1) % combo.length;

      if (nextIndex === 0) {
        const newRepsLeft = remainingReps - 1;
        setRepsLeft(newRepsLeft);
        trainingStateRef.current.remainingReps = newRepsLeft;

        if (newRepsLeft <= 0) {
          setIsTraining(false);
          trainingStateRef.current.isActive = false;
          setCurrentPunch("Workout Complete!");
          currentPunchRef.current = "";

          const durationMs = trainingStartedAtRef.current
            ? Date.now() - trainingStartedAtRef.current
            : undefined;
          trainingStartedAtRef.current = null;

          const breakdown = punchBreakdownRef.current;
          const hasBreakdown = Object.values(breakdown).some(
            (count) => (count ?? 0) > 0,
          );

          completeWorkout({
            combo: comboString,
            reps,
            durationMs,
            detectedPunches: punchCountRef.current,
            punchBreakdown: hasBreakdown ? { ...breakdown } : undefined,
          })
            .then((res) => {
              setReward({
                xpGained: res.xpGained,
                levelGained: res.levelGained,
                isNewLevel: res.isNewLevel,
                scoring: res.scoring,
              });
              useAuthStore.getState().fetchUser();
            })
            .catch(console.error);
          return;
        }
      }

      trainingStateRef.current.index = nextIndex;
      nextPunch();
    }, intervalTime);
  }, [combo, comboString, intervalTime, playPunchSound, reps]);

  // Countdown effect: only ticks the 3-2-1 timer while training.
  useEffect(() => {
    if (!isTraining || countdown <= 0) return;

    if (audioContextRef.current) {
      playBeep(330, 200);
    }

    const id = setTimeout(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    countdownRef.current = id;

    return () => {
      clearTimeout(id);
      if (countdownRef.current === id) {
        countdownRef.current = null;
      }
    };
  }, [countdown, isTraining, playBeep]);

  // Start the cue sequence exactly once when the countdown reaches zero.
  // Keeping this separate stops re-renders (camera punches, settings, etc.)
  // from restarting the current punch and replaying its sound.
  useEffect(() => {
    if (
      isTraining &&
      countdown === 0 &&
      !sequenceStartedRef.current &&
      trainingStateRef.current.isActive
    ) {
      sequenceStartedRef.current = true;
      traceStartedAtRef.current = recordSessionRef.current ? Date.now() : null;
      nextPunch();
    }
  }, [countdown, isTraining, nextPunch]);

  // Update training state ref when repsLeft changes
  useEffect(() => {
    trainingStateRef.current.remainingReps = repsLeft;
  }, [repsLeft]);

  // Reset repsLeft only when the configured repetition count changes, so the
  // workout-complete state (repsLeft === 0) isn't overwritten on finish.
  useEffect(() => {
    setRepsLeft(reps);
  }, [reps]);

  // Start training
  const startTraining = useCallback(() => {
    if (!isFullyLoaded) {
      alert("Please wait for all resources to load first.");
      return;
    }

    setPunchCount(0);
    punchCountRef.current = 0;
    punchBreakdownRef.current = {};
    punchTrackerRef.current.reset();
    keypointBufferRef.current = [];
    currentPunchRef.current = "";
    cueSerialRef.current = 0;
    lastRecordedCueRef.current = 0;
    isPausedRef.current = false;
    traceFramesRef.current = [];
    traceEventsRef.current = [];
    traceStartedAtRef.current = null;
    setHasTraceData(false);
    trainingStartedAtRef.current = Date.now();
    setReward(null);
    initAudioContext();
    setRepsLeft(reps);
    setCountdown(COUNTDOWN_DURATION);
    sequenceStartedRef.current = false;
    setIsTraining(true);
    setIsPaused(false);
    trainingStateRef.current = {
      index: 0,
      remainingReps: reps,
      isActive: true,
    };
  }, [isFullyLoaded, reps, initAudioContext]);

  // Stop training
  const stopTraining = useCallback(() => {
    setCountdown(0);
    setIsTraining(false);
    setIsPaused(false);
    sequenceStartedRef.current = false;
    trainingStateRef.current.isActive = false;

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (countdownRef.current) {
      clearTimeout(countdownRef.current);
      countdownRef.current = null;
    }

    setCurrentPunch("");
    currentPunchRef.current = "";
    cueSerialRef.current = 0;
    lastRecordedCueRef.current = 0;
    isPausedRef.current = false;
    keypointBufferRef.current = [];
    setCurrentIndex(0);
    setRepsLeft(reps);
    punchTrackerRef.current.reset();
    traceStartedAtRef.current = null;
    trainingStartedAtRef.current = null;
  }, [reps]);

  // Auto-dismiss reward toast after 4s
  useEffect(() => {
    if (!reward) return;
    const id = setTimeout(() => setReward(null), 4000);
    return () => clearTimeout(id);
  }, [reward]);

  // Toggle pause
  const togglePause = useCallback(() => {
    const newPausedState = !isPaused;
    setIsPaused(newPausedState);
    isPausedRef.current = newPausedState;

    if (newPausedState) {
      keypointBufferRef.current = [];
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    } else {
      nextPunch();
    }
  }, [isPaused, nextPunch]);

  const exportRecording = useCallback(() => {
    const samples = recordedSamplesRef.current;
    const trace = traceFramesRef.current;
    const events = traceEventsRef.current;
    if (samples.length === 0 && trace.length === 0) return;

    const dataset = buildTrainingDataset(samples, {
      captureIntervalMs: DETECTION_INTERVAL,
      combo: comboString,
      trace,
      events,
    });
    const blob = new Blob([serializeTrainingDataset(dataset)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");

    anchor.href = url;
    anchor.download = `boxlit-keypoints-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, [comboString]);

  const clearRecording = useCallback(() => {
    recordedSamplesRef.current = [];
    traceFramesRef.current = [];
    traceEventsRef.current = [];
    lastRecordedCueRef.current = 0;
    setRecordedCount(0);
    setHasTraceData(false);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (countdownRef.current) clearTimeout(countdownRef.current);
      if (animationIdRef.current) cancelAnimationFrame(animationIdRef.current);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }

      detectorRef.current?.dispose();

      if (audioContextRef.current) {
        audioContextRef.current.close();
      }

      tf.disposeVariables();
    };
  }, []);

  // Fullscreen toggle
  const toggleFullscreen = useCallback(() => {
    if (!hudContainerRef.current) return;

    if (!document.fullscreenElement) {
      hudContainerRef.current.requestFullscreen().catch(console.error);
    } else {
      document.exitFullscreen().catch(console.error);
    }
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, filter: "blur(10px)" }}
      animate={{ opacity: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      ref={mainContainerRef}
      className="min-h-screen relative h-full text-white bg-black/50 pt-20"
    >
      {/* Train background */}
      <div className="train-bg w-full h-full fixed top-0 left-0 opacity-5 -z-10" />

      {/* Scanlines overlay */}
      <div
        className="fixed inset-0 pointer-events-none z-50 opacity-10"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.3) 2px, rgba(0,0,0,0.3) 4px)",
        }}
      />
      <span className="absolute -z-1 blur-[400px] top-0 left-0 w-[50%] h-[40%] bg-[#ffffff94]" />
      <span className="absolute -z-1 blur-[400px] top-0 right-0 w-[50%] h-[40%] bg-[#575cfa43] " />
{/* ── HEADER ── */}
      <header className="hidden">{/* Hidden - moved to TrainHud */}</header>

      {/* ── MAIN ── */}
      <main className="pt-10 pb-32 px-4 flex flex-col items-center justify-center gap-6">
        {modelLoadError && (
          <p
            role="alert"
            className="w-full max-w-4xl rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            {modelLoadError}
          </p>
        )}
        {/* HUD */}
        <div
          ref={hudContainerRef}
          className={`w-full flex items-center justify-center ${
            isFullscreen ? "max-w-none h-screen" : "max-w-4xl "
          }`}
        >
          <TrainHud
            canvasRef={canvasRef}
            videoRef={videoRef}
            toggleCamera={toggleCamera}
            cameraEnabled={cameraEnabled}
            punchCount={punchCount}
            countdown={countdown}
            isTraining={isTraining}
            currentPunch={currentPunch}
            repsLeft={repsLeft}
            reps={reps}
            currentIndex={currentIndex}
            punchTypes={punchTypes}
            isFullyLoaded={isFullyLoaded}
            isModelLoaded={isModelLoaded}
            isAudioLoaded={isAudioLoaded}
            toggleFullscreen={toggleFullscreen}
            isFullscreen={isFullscreen}
            reward={reward}
          />
        </div>

        <div className="w-full flex justify-center items-center flex-col">
           <div className={` ${isFullscreen ? "hidden" : " w-full max-w-4xl"}`}>
            {/* Combo Tray */}
           
              <ComboTray
                combo={combo}
                currentIndex={currentIndex}
                isTraining={isTraining}
                isPaused={isPaused}
                punchTypes={punchTypes}
                comboString={comboString}
              />
         
            {/* Controls */}
            
              <TrainControls
                setShowSettings={setShowSettings}
                showSettings={showSettings}
                isTraining={isTraining}
                startTraining={startTraining}
                stopTraining={stopTraining}
                isPaused={isPaused}
                togglePause={togglePause}
                intervalTime={intervalTime}
                setIntervalTime={setIntervalTime}
                reps={reps}
                setReps={setReps}
                setRepsLeft={setRepsLeft}
                recordSession={recordSession}
                setRecordSession={setRecordSession}
                recordedCount={recordedCount}
                hasTraceData={hasTraceData}
                exportRecording={exportRecording}
                clearRecording={clearRecording}
              />
       
          </div>
        </div>
      </main>

      {/* ── FOOTER ── */}
      <footer
        className={`fixed bottom-0 left-0 right-0 z-40 px-4 py-3 bg-gradient-to-t from-black/95 to-transparent ${
          isFullscreen ? "hidden" : ""
        }`}
      >
        <p className="text-center text-gray-500 text-xs tracking-widest uppercase pb-10">
         Follow the visual and audio cues to complete your boxing combo<br/>
*Punch count is approximate — for training use only.
        </p>
      </footer>
    </motion.div>
  );
}
