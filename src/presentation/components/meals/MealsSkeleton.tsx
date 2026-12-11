/** Placeholders shaped like the meals screen: total, actions and the day's list. */

export default function MealsSkeleton() {
    return (
        <div role="status" aria-label="Cargando comidas" className="flex flex-col gap-4">
            <div className="skeleton h-32 w-full rounded-2xl" />
            <div className="skeleton h-12 w-full rounded-xl" />
            <div className="grid grid-cols-2 gap-3">
                <div className="skeleton h-12 rounded-xl" />
                <div className="skeleton h-12 rounded-xl" />
            </div>
            <div className="skeleton h-16 w-full rounded-xl" />
            <div className="skeleton h-16 w-full rounded-xl" />
        </div>
    );
}
