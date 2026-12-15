#pragma once

#include <Arduino.h>
#include <Servo.h>

#include "Position_tracking.h"

extern const uint8_t X_STEP_PIN;
extern const uint8_t X_DIR_PIN;
extern const uint8_t Y_STEP_PIN;
extern const uint8_t Y_DIR_PIN;
extern const uint8_t Z_STEP_PIN;
extern const uint8_t Z_DIR_PIN;
extern const uint8_t STEPPER_ENABLE_PIN;
extern const uint8_t PEN_SERVO_PIN;
extern const uint8_t PEN_UP_ANGLE;
extern const uint8_t PEN_DOWN_ANGLE;
extern const float X_STEPS_PER_MM;
extern const float Y_STEPS_PER_MM;
extern const float Z_STEPS_PER_MM;
extern const float MAX_X_MM;
extern const float MAX_Y_MM;
extern const float MAX_Z_MM;
extern const bool X_DIR_INVERTED;
extern const bool Y_DIR_INVERTED;
extern const bool Z_DIR_INVERTED;

extern Servo penServo;

void configureMachine();
bool moveToXY(float x, float y);
bool moveToXYZ(float x, float y, float z);
Point2D getEstimatedXY();
float getEstimatedZ();
void penUp();
void penDown();
void setCurrentPosition(float x, float y);
void setCurrentPositionXYZ(float x, float y, float z);
void setHomeToCurrentPosition();
void setAxisZero(char axis);
float getAxisStepsPerMm(char axis);
bool setAxisStepsPerMm(char axis, float stepsPerMm);
void enableMotors();
void disableMotors();
