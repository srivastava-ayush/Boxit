import express from "express";
import { protect } from "../middlewares/auth.middleware";
import { validateBody } from "../middlewares/validate.middleware";
import { workoutSchema } from "../validation/workout.schema";
import {
  createWorkout,
  getWorkoutStats,
  listWorkouts,
} from "../controllers/workout.controller";

const workoutRouter = express.Router();

workoutRouter.post("/", protect, validateBody(workoutSchema), createWorkout);
workoutRouter.get("/stats", protect, getWorkoutStats);
workoutRouter.get("/", protect, listWorkouts);

export default workoutRouter;
