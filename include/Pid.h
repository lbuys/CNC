#pragma once

#include <Arduino.h>

struct PidController {
  float kp;
  float ki;
  float kd;
  float integral;
  float previousError;
  float outputMin;
  float outputMax;
  bool initialized;
};

void resetPid(PidController& pid);

float updatePid(PidController& pid, float setpoint, float measurement,
                float deltaTimeSeconds);
