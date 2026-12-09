# Spec: Data Model & Calendar Logic

Para resolver la UI del calendario de manera eficiente, el dominio separa la "Rutina" en dos entidades distintas:

## 1. `RoutineTemplate` (El Futuro / El Plan)
Es la "plantilla" de la rutina. 
- Contiene los ejercicios planeados, las series objetivo, las repeticiones objetivo y el último peso conocido.
- **Uso:** Si el usuario navega a un día futuro o al día de hoy en el calendario, el sistema lee de aquí.
- **Mutación:** Solo se actualiza como resultado de una evaluación de Sobrecarga Progresiva exitosa.

## 2. `WorkoutLog` (El Pasado / La Realidad)
Es el registro inmutable de la sesión.
- Contiene la fecha exacta, los ejercicios, el peso exacto levantado y las repeticiones exactas logradas por serie.
- **Uso:** Si el usuario navega a un día pasado en el calendario, ve esta entidad. No afecta la plantilla actual.
- Cada serie realizada puede llevar `toFailure: true` (JSON `to_failure`) si se llegó al fallo muscular. Se omite cuando no.

## Objetivos por serie
`RoutineTemplate` guarda un objetivo (reps y peso) por serie. El editor de rutina permite "Igual en todas" o "Por serie".


## Rutinas guardadas (mazos)
El usuario guarda hasta 3 rutinas semanales y entrena una, la activa.
- Cada `RoutineTemplate` (un día) lleva `slot` (1 a 3; sin `slot` = 1). Un día de la semana es único por usuario y slot.
- `routine_settings` (una fila por usuario) guarda `active_slot` y `deck_names` (3 nombres; "" = "Rutina N").
- El dashboard, el entrenamiento, el intercambio de días y las estadísticas leen solo la rutina activa.
- **Progreso compartido:** al terminar un entrenamiento, si un ejercicio cambió de esquema, el mismo ejercicio en las otras rutinas toma el esquema nuevo. Los otros días de la misma rutina no se tocan.
- **Copiar de otro usuario:** se copian días, ejercicios, series y repeticiones, con peso 0 (nunca se sugiere peso). Un ejercicio personalizado del otro usuario queda como nombre libre.
