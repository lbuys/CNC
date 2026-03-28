#pragma once

#include <Arduino.h>
#include <Servo.h>

#include "Position_tracking.h"

extern const uint8_t SERVO_X_PIN;
extern const uint8_t SERVO_Y_PIN;
extern const uint8_t PEN_SERVO_PIN;
extern const ServoPlotterGeometry PLOTTER_GEOMETRY;
extern const uint8_t PEN_UP_ANGLE;
extern const uint8_t PEN_DOWN_ANGLE;

extern Servo xServo;
extern Servo yServo;
extern Servo penServo;

void configureServos();
bool moveToXY(float x, float y);
Point2D getEstimatedXY();
void penUp();
void penDown();
