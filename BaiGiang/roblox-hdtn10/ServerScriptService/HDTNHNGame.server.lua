local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")

local remotes = ReplicatedStorage:FindFirstChild("HDTNHNGameRemotes")
if not remotes then
	remotes = Instance.new("Folder")
	remotes.Name = "HDTNHNGameRemotes"
	remotes.Parent = ReplicatedStorage
end

local gameEvent = remotes:FindFirstChild("GameEvent")
if not gameEvent then
	gameEvent = Instance.new("RemoteEvent")
	gameEvent.Name = "GameEvent"
	gameEvent.Parent = remotes
end

local submitAnswer = remotes:FindFirstChild("SubmitAnswer")
if not submitAnswer then
	submitAnswer = Instance.new("RemoteEvent")
	submitAnswer.Name = "SubmitAnswer"
	submitAnswer.Parent = remotes
end

local stations = {
	{
		id = "study",
		title = "Trạm 1 · Học tập chủ động",
		position = Vector3.new(-48, 0, -34),
		color = Color3.fromRGB(57, 134, 196),
		question = "Ngày mai nhóm em thuyết trình, nhưng chưa ai nhận việc. Em nên làm gì?",
		options = {
			"Chờ giáo viên chia việc cho từng bạn.",
			"Chủ động đề xuất chia việc theo thế mạnh và thống nhất thời hạn.",
			"Chọn phần dễ nhất cho mình mà không báo nhóm.",
			"Nhờ bạn gửi bài để mình chép lại.",
		},
		answer = 2,
		explanation = "Chủ động là nhận ra việc cần làm, đề xuất cách làm và cùng nhóm chịu trách nhiệm.",
	},
	{
		id = "confidence",
		title = "Trạm 2 · Tự tin giao tiếp",
		position = Vector3.new(0, 0, -52),
		color = Color3.fromRGB(115, 91, 190),
		question = "Em hồi hộp trước khi trình bày. Cách nào thể hiện sự tự tin và tôn trọng người nghe?",
		options = {
			"Quay lưng đọc nguyên văn từ màn hình.",
			"Đứng thoải mái, nhìn người nghe và nói rõ ràng, vừa đủ nghe.",
			"Nói thật to và ngắt lời nếu có bạn góp ý.",
			"Im lặng, đợi người khác trình bày thay.",
		},
		answer = 2,
		explanation = "Nhớ quy tắc 3T: tư thế thoải mái, tầm mắt hướng đến người nghe, tiếng nói rõ ràng.",
	},
	{
		id = "teamwork",
		title = "Trạm 3 · Hợp tác khi bất đồng",
		position = Vector3.new(48, 0, -34),
		color = Color3.fromRGB(45, 154, 126),
		question = "Em không đồng ý với phương án của nhóm trưởng. Em nên phản hồi thế nào?",
		options = {
			"Nói: “Bạn sai rồi, phải làm theo ý mình.”",
			"Im lặng trong buổi họp rồi phàn nàn với nhóm khác.",
			"Nêu lí do bình tĩnh, đề xuất phương án khác và lắng nghe nhóm.",
			"Bỏ nhóm vì ý kiến của mình chưa được chọn.",
		},
		answer = 3,
		explanation = "Tự tin không phải tự cao: hãy trình bày có lí do, tôn trọng và sẵn sàng lắng nghe.",
	},
	{
		id = "family",
		title = "Trạm 4 · Giao tiếp trong gia đình",
		position = Vector3.new(-42, 0, 31),
		color = Color3.fromRGB(220, 145, 55),
		question = "Em bị điểm kém và lo bố mẹ buồn. Cách ứng xử nào phù hợp nhất?",
		options = {
			"Giấu bài kiểm tra và nói rằng mình chưa nhận được điểm.",
			"Đổ lỗi cho giáo viên hoặc các bạn.",
			"Chọn lúc phù hợp, chia sẻ thật và cùng bố mẹ nghĩ cách cải thiện.",
			"Đăng chuyện đó lên mạng để mọi người bênh mình.",
		},
		answer = 3,
		explanation = "Giao tiếp chân thành, bình tĩnh và cùng tìm giải pháp giúp gia đình hiểu nhau hơn.",
	},
	{
		id = "goal",
		title = "Trạm 5 · Thử thách 21 ngày",
		position = Vector3.new(42, 0, 31),
		color = Color3.fromRGB(192, 83, 106),
		question = "Mục tiêu nào cụ thể và dễ theo dõi nhất để rèn sự chủ động?",
		options = {
			"Em sẽ tự tin hơn.",
			"Em sẽ cố gắng thật nhiều.",
			"Trong 2 tuần tới, mỗi tuần em sẽ chủ động phát biểu hoặc hỏi bài ít nhất 2 lần.",
			"Em sẽ không bao giờ mắc lỗi nữa.",
		},
		answer = 3,
		explanation = "Mục tiêu tốt nêu rõ việc làm, số lần và thời hạn để em tự theo dõi tiến bộ.",
	},
}

local map = Workspace:FindFirstChild("HDTNHNMap")
if not map then
	map = Instance.new("Folder")
	map.Name = "HDTNHNMap"
	map.Parent = Workspace
end
map:ClearAllChildren()

local function makePart(name, size, position, color, material)
	local part = Instance.new("Part")
	part.Name = name
	part.Size = size
	part.Position = position
	part.Anchored = true
	part.Color = color
	part.Material = material or Enum.Material.SmoothPlastic
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Parent = map
	return part
end

makePart(
	"SchoolCourtyard",
	Vector3.new(180, 1, 180),
	Vector3.new(0, -0.5, 0),
	Color3.fromRGB(93, 159, 105),
	Enum.Material.Grass
)

local spawn = map:FindFirstChild("ClassSpawn")
if not spawn then
	spawn = Instance.new("SpawnLocation")
	spawn.Name = "ClassSpawn"
	spawn.Parent = map
end
spawn.Size = Vector3.new(12, 1, 12)
spawn.Position = Vector3.new(0, 0.5, 69)
spawn.Anchored = true
spawn.Neutral = true
spawn.Color = Color3.fromRGB(238, 226, 173)
spawn.Material = Enum.Material.Sand

local center = makePart(
	"WelcomeMarker",
	Vector3.new(1, 1, 1),
	Vector3.new(0, 8, 0),
	Color3.fromRGB(255, 255, 255)
)
center.Transparency = 1
center.CanCollide = false

local welcomeGui = Instance.new("BillboardGui")
welcomeGui.Name = "WelcomeSign"
welcomeGui.Size = UDim2.fromOffset(560, 110)
welcomeGui.AlwaysOnTop = true
welcomeGui.Adornee = center
welcomeGui.Parent = center

local welcomeText = Instance.new("TextLabel")
welcomeText.Size = UDim2.fromScale(1, 1)
welcomeText.BackgroundTransparency = 1
welcomeText.Font = Enum.Font.GothamBold
welcomeText.Text = "HÀNH TRÌNH CHỦ ĐỘNG, TỰ TIN\nHoàn thành 5 trạm để rèn kỹ năng HĐTNHN lớp 10"
welcomeText.TextColor3 = Color3.fromRGB(255, 255, 255)
welcomeText.TextScaled = true
welcomeText.TextStrokeTransparency = 0.25
welcomeText.Parent = welcomeGui

local promptParts = {}
for index, station in ipairs(stations) do
	makePart(
		"StationPad_" .. station.id,
		Vector3.new(24, 0.5, 20),
		station.position + Vector3.new(0, 0.25, 0),
		station.color,
		Enum.Material.SmoothPlastic
	)

	makePart(
		"StationPost_" .. station.id,
		Vector3.new(1.2, 4, 1.2),
		station.position + Vector3.new(0, 2.5, 0),
		Color3.fromRGB(242, 242, 242),
		Enum.Material.Metal
	)

	local beacon = makePart(
		"StationBeacon_" .. station.id,
		Vector3.new(3, 1, 3),
		station.position + Vector3.new(0, 5, 0),
		station.color,
		Enum.Material.Neon
	)
	beacon.CanCollide = false
	promptParts[station.id] = beacon

	local labelGui = Instance.new("BillboardGui")
	labelGui.Name = "StationLabel"
	labelGui.Size = UDim2.fromOffset(300, 70)
	labelGui.StudsOffset = Vector3.new(0, 1.8, 0)
	labelGui.AlwaysOnTop = true
	labelGui.Adornee = beacon
	labelGui.Parent = beacon

	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundTransparency = 1
	label.Font = Enum.Font.GothamBold
	label.Text = tostring(index) .. ". " .. station.title
	label.TextColor3 = Color3.fromRGB(255, 255, 255)
	label.TextScaled = true
	label.TextWrapped = true
	label.TextStrokeTransparency = 0.2
	label.Parent = labelGui

	local prompt = Instance.new("ProximityPrompt")
	prompt.ActionText = "Thử thách"
	prompt.ObjectText = station.title
	prompt.KeyboardKeyCode = Enum.KeyCode.E
	prompt.GamepadKeyCode = Enum.KeyCode.ButtonX
	prompt.HoldDuration = 0
	prompt.MaxActivationDistance = 12
	prompt.RequiresLineOfSight = false
	prompt.Parent = beacon
end

local playerStates = {}

local function setupPlayer(player)
	local leaderstats = player:FindFirstChild("leaderstats")
	if not leaderstats then
		leaderstats = Instance.new("Folder")
		leaderstats.Name = "leaderstats"
		leaderstats.Parent = player
	end

	local score = leaderstats:FindFirstChild("Điểm")
	if not score then
		score = Instance.new("IntValue")
		score.Name = "Điểm"
		score.Parent = leaderstats
	end
	score.Value = 0

	local stationCount = leaderstats:FindFirstChild("Trạm")
	if not stationCount then
		stationCount = Instance.new("IntValue")
		stationCount.Name = "Trạm"
		stationCount.Parent = leaderstats
	end
	stationCount.Value = 0

	playerStates[player] = {
		score = score,
		stationCount = stationCount,
		completed = {},
		activeStation = nil,
		lastSubmit = 0,
	}
end

for _, player in ipairs(Players:GetPlayers()) do
	setupPlayer(player)
end
Players.PlayerAdded:Connect(setupPlayer)

for _, station in ipairs(stations) do
	local prompt = promptParts[station.id]:FindFirstChildOfClass("ProximityPrompt")
	prompt.Triggered:Connect(function(player)
		local state = playerStates[player]
		if not state or state.completed[station.id] or state.activeStation then
			return
		end

		state.activeStation = station.id
		gameEvent:FireClient(player, "Question", {
			stationId = station.id,
			title = station.title,
			question = station.question,
			options = station.options,
		})
	end)
end

submitAnswer.OnServerEvent:Connect(function(player, stationId, answerIndex)
	local state = playerStates[player]
	if not state or typeof(stationId) ~= "string" or typeof(answerIndex) ~= "number" then
		return
	end

	local now = os.clock()
	if now - state.lastSubmit < 0.25 then
		return
	end
	state.lastSubmit = now

	local station
	for _, candidate in ipairs(stations) do
		if candidate.id == stationId then
			station = candidate
			break
		end
	end

	if not station or state.activeStation ~= stationId or answerIndex % 1 ~= 0 then
		return
	end

	local options = station.options
	if answerIndex < 1 or answerIndex > #options then
		return
	end

	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	local promptPart = promptParts[stationId]
	if not root or not promptPart or (root.Position - promptPart.Position).Magnitude > 18 then
		state.activeStation = nil
		gameEvent:FireClient(player, "Result", {
			correct = false,
			status = "Em đã đi xa trạm. Hãy quay lại để thử thách lại nhé.",
			message = "Lượt này chưa được chấm; điểm và tiến độ của em vẫn được giữ nguyên.",
			score = state.score.Value,
			stationCount = state.stationCount.Value,
			allComplete = false,
		})
		return
	end

	state.activeStation = nil
	local isCorrect = answerIndex == station.answer
	local allComplete = false
	local message = station.explanation

	if isCorrect and not state.completed[stationId] then
		state.completed[stationId] = true
		state.score.Value = state.score.Value + 10
		state.stationCount.Value = state.stationCount.Value + 1
		allComplete = state.stationCount.Value == #stations
		if allComplete then
			message = message .. "\n\nEm đã hoàn thành cả 5 trạm! Hãy chọn một việc cụ thể để thực hiện trong tuần này."
		end
	end

	gameEvent:FireClient(player, "Result", {
		correct = isCorrect,
		status = isCorrect and "Chính xác! +10 điểm." or "Chưa đúng. Hãy đọc gợi ý rồi thử lại tại trạm.",
		message = message,
		score = state.score.Value,
		stationCount = state.stationCount.Value,
		allComplete = allComplete,
	})
end)

Players.PlayerRemoving:Connect(function(player)
	playerStates[player] = nil
end)
