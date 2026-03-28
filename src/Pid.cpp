#include "Position_tracking.h"
#include "Pid.h"
#include "config.h"

void resetPid(PidController& pid) {
  pid.integral = 0.0f;
  pid.previousError = 0.0f;
  pid.initialized = false;
}

float updatePid(PidController& pid, float setpoint, float measurement,
                float deltaTimeSeconds) {
  if (deltaTimeSeconds <= 0.0f) {
    return 0.0f;
  }

  const float error = setpoint - measurement;

  if (!pid.initialized) {
    pid.previousError = error;
    pid.initialized = true;
  }

  pid.integral += error * deltaTimeSeconds;
  const float derivative = (error - pid.previousError) / deltaTimeSeconds;

  float output = (pid.kp * error) + (pid.ki * pid.integral) +
                 (pid.kd * derivative);

  if (output > pid.outputMax) {
    output = pid.outputMax;
  } else if (output < pid.outputMin) {
    output = pid.outputMin;
  }

  pid.previousError = error;
  return output;
}
