local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local player = Players.LocalPlayer
local remotes = ReplicatedStorage:WaitForChild("HDTNHNGameRemotes")
local gameEvent = remotes:WaitForChild("GameEvent")
local submitAnswer = remotes:WaitForChild("SubmitAnswer")

local screenGui = Instance.new("ScreenGui")
screenGui.Name = "HDTNHNGameGui"
screenGui.ResetOnSpawn = false
screenGui.Parent = player:WaitForChild("PlayerGui")

local panel = Instance.new("Frame")
panel.Name = "QuestionPanel"
panel.AnchorPoint = Vector2.new(0.5, 0.5)
panel.Position = UDim2.fromScale(0.5, 0.5)
panel.Size = UDim2.fromScale(0.86, 0.82)
panel.BackgroundColor3 = Color3.fromRGB(29, 42, 65)
panel.Visible = false
panel.Parent = screenGui

local panelCorner = Instance.new("UICorner")
panelCorner.CornerRadius = UDim.new(0, 16)
panelCorner.Parent = panel

local panelPadding = Instance.new("UIPadding")
panelPadding.PaddingTop = UDim.new(0, 14)
panelPadding.PaddingBottom = UDim.new(0, 14)
panelPadding.PaddingLeft = UDim.new(0, 18)
panelPadding.PaddingRight = UDim.new(0, 18)
panelPadding.Parent = panel

local title = Instance.new("TextLabel")
title.Name = "Title"
title.Size = UDim2.new(1, -52, 0.12, 0)
title.BackgroundTransparency = 1
title.Font = Enum.Font.GothamBold
title.Text = "Thử thách"
title.TextColor3 = Color3.fromRGB(255, 255, 255)
title.TextScaled = true
title.TextXAlignment = Enum.TextXAlignment.Left
title.Parent = panel

local closeButton = Instance.new("TextButton")
closeButton.Name = "CloseButton"
closeButton.AnchorPoint = Vector2.new(1, 0)
closeButton.Position = UDim2.new(1, 0, 0, 0)
closeButton.Size = UDim2.fromOffset(42, 42)
closeButton.BackgroundColor3 = Color3.fromRGB(75, 91, 119)
closeButton.Font = Enum.Font.GothamBold
closeButton.Text = "X"
closeButton.TextColor3 = Color3.fromRGB(255, 255, 255)
closeButton.TextSize = 18
closeButton.Parent = panel

local closeCorner = Instance.new("UICorner")
closeCorner.CornerRadius = UDim.new(0, 10)
closeCorner.Parent = closeButton

local question = Instance.new("TextLabel")
question.Name = "Question"
question.Position = UDim2.new(0, 0, 0.14, 0)
question.Size = UDim2.new(1, 0, 0.13, 0)
question.BackgroundTransparency = 1
question.Font = Enum.Font.GothamSemibold
question.TextColor3 = Color3.fromRGB(248, 220, 135)
question.TextScaled = true
question.TextWrapped = true
question.TextXAlignment = Enum.TextXAlignment.Left
question.TextYAlignment = Enum.TextYAlignment.Center
question.Parent = panel

local optionsFrame = Instance.new("ScrollingFrame")
optionsFrame.Name = "Options"
optionsFrame.Position = UDim2.new(0, 0, 0.29, 0)
optionsFrame.Size = UDim2.new(1, 0, 0.56, 0)
optionsFrame.BackgroundTransparency = 1
optionsFrame.BorderSizePixel = 0
optionsFrame.CanvasSize = UDim2.new(0, 0, 0, 0)
optionsFrame.AutomaticCanvasSize = Enum.AutomaticSize.Y
optionsFrame.ScrollBarThickness = 6
optionsFrame.ScrollingDirection = Enum.ScrollingDirection.Y
optionsFrame.Parent = panel

local listLayout = Instance.new("UIListLayout")
listLayout.Padding = UDim.new(0, 8)
listLayout.SortOrder = Enum.SortOrder.LayoutOrder
listLayout.Parent = optionsFrame

local optionsPadding = Instance.new("UIPadding")
optionsPadding.PaddingTop = UDim.new(0, 2)
optionsPadding.PaddingBottom = UDim.new(0, 8)
optionsPadding.PaddingLeft = UDim.new(0, 2)
optionsPadding.PaddingRight = UDim.new(0, 8)
optionsPadding.Parent = optionsFrame

local feedback = Instance.new("TextLabel")
feedback.Name = "Feedback"
feedback.Position = UDim2.new(0, 0, 0.87, 0)
feedback.Size = UDim2.new(1, 0, 0.11, 0)
feedback.BackgroundTransparency = 1
feedback.Font = Enum.Font.Gotham
feedback.TextColor3 = Color3.fromRGB(210, 230, 245)
feedback.TextSize = 16
feedback.TextWrapped = true
feedback.TextXAlignment = Enum.TextXAlignment.Left
feedback.TextYAlignment = Enum.TextYAlignment.Top
feedback.Parent = panel

local currentStationId
local answerPending = false
local choiceButtons = {}

local function clearChoices()
	for _, button in ipairs(choiceButtons) do
		button:Destroy()
	end
	table.clear(choiceButtons)
end

local function makeChoiceButton(text, index)
	local button = Instance.new("TextButton")
	button.Name = "Choice" .. index
	button.Size = UDim2.new(1, -8, 0, 54)
	button.AutomaticSize = Enum.AutomaticSize.Y
	button.BackgroundColor3 = Color3.fromRGB(54, 75, 108)
	button.Font = Enum.Font.Gotham
	button.Text = text
	button.TextColor3 = Color3.fromRGB(255, 255, 255)
	button.TextSize = 17
	button.TextWrapped = true
	button.TextXAlignment = Enum.TextXAlignment.Left
	button.Parent = optionsFrame

	local padding = Instance.new("UIPadding")
	padding.PaddingTop = UDim.new(0, 10)
	padding.PaddingBottom = UDim.new(0, 10)
	padding.PaddingLeft = UDim.new(0, 12)
	padding.PaddingRight = UDim.new(0, 10)
	padding.Parent = button

	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 9)
	corner.Parent = button

	button.Activated:Connect(function()
		if answerPending or not currentStationId then
			return
		end
		answerPending = true
		for _, choice in ipairs(choiceButtons) do
			choice.Active = false
			choice.AutoButtonColor = false
		end
		submitAnswer:FireServer(currentStationId, index)
	end)

	table.insert(choiceButtons, button)
end

closeButton.Activated:Connect(function()
	panel.Visible = false
	currentStationId = nil
	answerPending = false
	clearChoices()
end)

gameEvent.OnClientEvent:Connect(function(action, payload)
	if action == "Question" then
		currentStationId = payload.stationId
		answerPending = false
		title.Text = payload.title
		question.Text = payload.question
		feedback.Text = "Chọn phương án phù hợp nhất. Em có thể thử lại nếu chưa đúng."
		clearChoices()
		for index, option in ipairs(payload.options) do
			makeChoiceButton(option, index)
		end
		panel.Visible = true
	elseif action == "Result" then
		answerPending = false
		currentStationId = nil
		clearChoices()
		feedback.Text = payload.status
			.. "\n"
			.. payload.message
			.. "\nTiến độ: "
			.. tostring(payload.stationCount)
			.. "/5 trạm · "
			.. tostring(payload.score)
			.. " điểm"
		panel.Visible = true
	end
end)
