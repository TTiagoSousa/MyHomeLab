import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { HeartRateService } from './heart-rate.service';
import { SkinTemperatureService } from './skin-temperature.service';
import { BloodOxygenService } from './blood-oxygen.service';
import { StressService } from './stress.service';
import { ExerciseService } from './exercise.service';
import { StepsService } from './steps.service';
import { WeightService } from './weight.service';
import { WaterService } from './water.service';
import { LabsService } from './labs.service';
import { HealthRecordsService } from './health-records.service';
import { HealthRecordsController } from './health-records.controller';
import { NutritionService } from './nutrition.service';
import { NutritionController } from './nutrition.controller';
import { BodyService } from './body.service';
import { BodyController } from './body.controller';
import { WellbeingService } from './wellbeing.service';
import { WellbeingController } from './wellbeing.controller';
import { MedicalService } from './medical.service';
import { MedicalController } from './medical.controller';
import { IntakesService } from './intakes.service';
import { IntakesController } from './intakes.controller';
import { OpenGymController } from './opengym/opengym.controller';
import { OpenGymService } from './opengym/opengym.service';
import { OpenGymScheduler } from './opengym/opengym.scheduler';
import { RenphoController } from './renpho/renpho.controller';
import {
  HealthDocumentsController,
  HealthHistoryController,
} from './documents/health-documents.controller';
import { HealthDocumentsService } from './documents/health-documents.service';
import { HealthHistoryService } from './documents/health-history.service';
import { RenphoService } from './renpho/renpho.service';
import { RenphoScheduler } from './renpho/renpho.scheduler';
import { HealthRemindersService } from './health-reminders.service';
import { AiCredentialModule } from 'src/ai-credential/ai-credential.module';
import { NotificationModule } from 'src/notification/notification.module';
import { HealthReminderScheduler } from './health-reminder.scheduler';
import { HealthMetricsController } from './health-metrics.controller';
import { HealthMetricsService } from './health-metrics.service';
import { MeasurementDevicesService } from './measurement-devices.service';
import { HealthFormsService } from './health-forms.service';
import { CalendarModule } from 'src/calendar/calendar.module';
import { HealthAgendaController } from './health-agenda.controller';
import { HealthAgendaService } from './health-agenda.service';

import { HealthDayService } from './health-day.service';

import { HealthTodayService } from './health-today.service';
import { HealthVisitPrepService } from './health-visit-prep.service';
import { HealthCalendarService } from './health-calendar.service';
import { HealthSettingsService } from './health-settings.service';
import { MedicationDosesService } from './medication-doses.service';
import { HealthFilesController } from './health-files.controller';
import { HealthFilesService } from './health-files.service';
import { HealthProblemsService } from './health-problems.service';

@Module({
  imports: [AiCredentialModule, NotificationModule, CalendarModule],
  controllers: [
    HealthController,
    HealthRecordsController,
    NutritionController,
    BodyController,
    WellbeingController,
    MedicalController,
    IntakesController,
    OpenGymController,
    RenphoController,
    HealthDocumentsController,
    HealthHistoryController,
    HealthMetricsController,
    HealthAgendaController,
    HealthFilesController,
  ],
  providers: [
    HealthService,
    HeartRateService,
    SkinTemperatureService,
    BloodOxygenService,
    StressService,
    ExerciseService,
    StepsService,
    WeightService,
    WaterService,
    LabsService,
    HealthRecordsService,
    NutritionService,
    BodyService,
    WellbeingService,
    MedicalService,
    IntakesService,
    OpenGymService,
    OpenGymScheduler,
    RenphoService,
    RenphoScheduler,
    HealthDocumentsService,
    HealthHistoryService,
    HealthRemindersService,
    HealthReminderScheduler,
    HealthMetricsService,
    MeasurementDevicesService,
    HealthFormsService,
    HealthAgendaService,

    HealthDayService,

    HealthTodayService,
    HealthVisitPrepService,
    HealthCalendarService,
    HealthSettingsService,
    MedicationDosesService,
    HealthFilesService,
    HealthProblemsService,
  ],
  exports: [
    HealthService,
    HeartRateService,
    SkinTemperatureService,
    BloodOxygenService,
    StressService,
    ExerciseService,
    StepsService,
    WeightService,
    WaterService,
    LabsService,
    HealthRecordsService,
    NutritionService,
    BodyService,
    WellbeingService,
    MedicalService,
    IntakesService,
    OpenGymService,
    HealthRemindersService,
    HealthMetricsService,
    HealthFormsService,
    HealthAgendaService,
    HealthSettingsService,
    MedicationDosesService,
    HealthDayService,
    HealthTodayService,
    HealthVisitPrepService,
  ],
})
export class HealthModule {}
