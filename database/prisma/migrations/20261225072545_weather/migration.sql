-- CreateTable
CREATE TABLE "raw_venue_weather" (
    "venue" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "rain_mm" DOUBLE PRECISION,
    "wind_kmh" DOUBLE PRECISION,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_venue_weather_pkey" PRIMARY KEY ("venue","date","kind")
);

-- CreateTable
CREATE TABLE "fixture_weather" (
    "fixture_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "rain_mm" DOUBLE PRECISION,
    "wind_kmh" DOUBLE PRECISION,
    "loaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fixture_weather_pkey" PRIMARY KEY ("fixture_id")
);

-- AddForeignKey
ALTER TABLE "fixture_weather" ADD CONSTRAINT "fixture_weather_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;
