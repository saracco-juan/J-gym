/**
 * RoutineTemplate — "El Futuro / El Plan"
 *
 * Plantilla de la rutina que contiene los ejercicios planeados,
 * series objetivo, repeticiones objetivo y último peso conocido.
 * Solo se actualiza tras una evaluación de sobrecarga progresiva exitosa.
 */

import type { ExerciseRef } from "../catalog/types";
import type { IExercise, ISetPlan } from "./exercises";

/** Un ejercicio dentro de la plantilla con sus series planeadas. */
export interface IRoutineExercise {
    exercise: IExercise;
    /** Catalog or custom reference. Absent on legacy free-text rows. */
    ref?: ExerciseRef;
    sets: ISetPlan[];
}

/** Plantilla completa de un día de entrenamiento. */
export interface IRoutineTemplate {
    id: string;
    userId: string;
    dayName: string;
    /** Saved routine (1 to 3) this day belongs to. Absent means 1. */
    slot?: number;
    exercises: IRoutineExercise[];
}
