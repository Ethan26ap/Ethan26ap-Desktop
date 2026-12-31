//go:build !windows

package main

import "log"

// Non-Windows builds only serve the app, for testing.
func showError(message string) { log.Println(message) }
func focusWindow()             {}
func runWindow(string)         { select {} }
